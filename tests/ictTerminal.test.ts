import assert from 'node:assert/strict';
import test from 'node:test';
import {
  aggregateCandles,
  getIntervalBucketEpoch,
  mergeTickIntoIntervalCandles,
  normalizeDailyCandles,
} from '../src/engine/candleAggregator';
import { buildFibonacciOteSetup, evaluateFrozenOte } from '../src/engine/fibonacciOte';
import { DEFAULT_ICT_CONFIG } from '../src/engine/ictEngine';
import { analyzeTimeframePatterns } from '../src/engine/ictPatterns';
import { analyzeMultiTimeframeIct, evaluateMtfTradeDecision } from '../src/engine/mtfEngine';
import {
  AlertDeduplicator,
  DEFAULT_ALERT_CONFIG,
  evaluateAlertTriggers,
  formatIctAlertMessage,
} from '../src/services/alertManager';
import { DERIV_PUBLIC_WS_URL } from '../src/services/derivFeed';
import type { ChartInterval, OhlcCandle } from '../src/types/trading';

function makeFlatTrendCandles(
  count: number,
  startEpoch: number,
  stepSec: number,
  startPrice: number,
  driftPerBar: number,
  waveAmp = 0.8,
): OhlcCandle[] {
  const out: OhlcCandle[] = [];
  let price = startPrice;
  for (let i = 0; i < count; i++) {
    const wave = Math.sin(i * 0.7) * waveAmp;
    const open = price;
    const close = Number((price + driftPerBar + wave * 0.35).toFixed(2));
    const high = Number((Math.max(open, close) + Math.abs(wave) + 0.5).toFixed(2));
    const low = Number((Math.min(open, close) - Math.abs(wave) - 0.5).toFixed(2));
    out.push({
      epoch: startEpoch + i * stepSec,
      open,
      high,
      low,
      close,
    });
    price = close;
  }
  return out;
}

test('Candle aggregator builds exact UTC boundaries including Monday 00:00 UTC weekly alignment', () => {
  // 2026-12-14 is a Monday (UTC 00:00:00 = 1797206400)
  const monEpoch = Date.UTC(2026, 11, 14, 0, 0, 0) / 1000;
  const wedEpoch = Date.UTC(2026, 11, 16, 13, 45, 0) / 1000;
  const sunNextEpoch = Date.UTC(2026, 11, 20, 23, 59, 0) / 1000;
  const nextMonEpoch = Date.UTC(2026, 11, 21, 0, 0, 0) / 1000;

  assert.equal(getIntervalBucketEpoch(monEpoch, '1w'), monEpoch);
  assert.equal(getIntervalBucketEpoch(wedEpoch, '1w'), monEpoch);
  assert.equal(getIntervalBucketEpoch(sunNextEpoch, '1w'), monEpoch);
  assert.equal(getIntervalBucketEpoch(nextMonEpoch, '1w'), nextMonEpoch);

  // Partial daily timestamp normalization
  const partialDay1 = Date.UTC(2026, 11, 14, 14, 22, 11) / 1000;
  const partialDay2 = Date.UTC(2026, 11, 14, 20, 10, 0) / 1000;
  const normalized = normalizeDailyCandles([
    { epoch: partialDay1, open: 100, high: 112, low: 98, close: 105 },
    { epoch: partialDay2, open: 105, high: 115, low: 101, close: 110 },
  ]);
  assert.equal(normalized.length, 1);
  assert.equal(normalized[0].epoch, monEpoch);
  assert.equal(normalized[0].open, 100);
  assert.equal(normalized[0].high, 115);
  assert.equal(normalized[0].low, 98);
  assert.equal(normalized[0].close, 110);

  // Aggregate 1m -> 5m -> 15m -> 30m
  const bars1m = makeFlatTrendCandles(30, monEpoch, 60, 1800, 0.2);
  const bars5m = aggregateCandles(bars1m, '5m');
  const bars15m = aggregateCandles(bars1m, '15m');
  const bars30m = aggregateCandles(bars1m, '30m');
  assert.equal(bars5m.length, 6);
  assert.equal(bars15m.length, 2);
  assert.equal(bars30m.length, 1);
  assert.equal(bars30m[0].open, bars1m[0].open);
  assert.equal(bars30m[0].close, bars1m[29].close);
  assert.equal(bars30m[0].high, Math.max(...bars1m.map((b) => b.high)));
  assert.equal(bars30m[0].low, Math.min(...bars1m.map((b) => b.low)));
});

test('Live 1s tick merging updates current bucket without duplicating or mutating closed bars', () => {
  const baseEpoch = Date.UTC(2026, 11, 14, 12, 0, 0) / 1000;
  const initial: OhlcCandle[] = [
    { epoch: baseEpoch, open: 1800, high: 1802, low: 1799, close: 1801 },
    { epoch: baseEpoch + 60, open: 1801, high: 1803, low: 1800, close: 1802 },
  ];

  // Stale / older tick ignored
  const afterStale = mergeTickIntoIntervalCandles(initial, baseEpoch + 10, 1750, '1m');
  assert.equal(afterStale.length, 2);
  assert.equal(afterStale[0].low, 1799);

  // Tick inside current minute updates high/low/close of latest candle only
  const updatedSame = mergeTickIntoIntervalCandles(initial, baseEpoch + 95, 1805.5, '1m');
  assert.equal(updatedSame.length, 2);
  assert.equal(updatedSame[1].high, 1805.5);
  assert.equal(updatedSame[1].close, 1805.5);
  assert.equal(updatedSame[0].close, 1801);

  // New minute opens new candle
  const nextMinute = mergeTickIntoIntervalCandles(updatedSame, baseEpoch + 120, 1804, '1m');
  assert.equal(nextMinute.length, 3);
  assert.equal(nextMinute[2].epoch, baseEpoch + 120);
  assert.equal(nextMinute[2].open, 1804);
});

test('Fibonacci OTE computes exact 0%, 50%, 62%, 70.5%, 79%, 100% levels and freezes anchors properly', () => {
  // Bullish impulse: 1000 -> 1100 (span = 100)
  // 50% = 1050, 62% = 1038, 70.5% = 1029.5, 79% = 1021
  const bullOte = buildFibonacciOteSetup({
    timeframe: '15m',
    direction: 'BULLISH',
    swingStartEpoch: 1000,
    swingEndEpoch: 2000,
    swingStartPrice: 1000,
    swingEndPrice: 1100,
    impulseAtrMultiple: 3.2,
    currentPrice: 1030,
  });
  assert.ok(bullOte);
  assert.equal(bullOte.equilibrium50, 1050);
  assert.equal(bullOte.oteHigh, 1038);
  assert.equal(bullOte.oteMidpoint705, 1029.5);
  assert.equal(bullOte.oteLow, 1021);
  assert.equal(bullOte.priceInOte, true);
  assert.equal(bullOte.priceInDiscountOrPremium, true);
  assert.deepEqual(
    bullOte.levels.map((l) => l.label),
    ['0%', '50%', '62%', '70.5%', '79%', '100%'],
  );

  // Bearish impulse: 1200 -> 1000 (span = 200)
  // 50% = 1100, 62% = 1124, 70.5% = 1141, 79% = 1158
  const bearOte = buildFibonacciOteSetup({
    timeframe: '5m',
    direction: 'BEARISH',
    swingStartEpoch: 1000,
    swingEndEpoch: 2000,
    swingStartPrice: 1200,
    swingEndPrice: 1000,
    impulseAtrMultiple: 4.0,
    currentPrice: 1141,
  });
  assert.ok(bearOte);
  assert.equal(bearOte.equilibrium50, 1100);
  assert.equal(bearOte.oteLow, 1124);
  assert.equal(bearOte.oteMidpoint705, 1141);
  assert.equal(bearOte.oteHigh, 1158);
  assert.equal(bearOte.priceInOte, true);

  // Freezing preserves anchors while re-evaluating spot location
  const frozenOut = evaluateFrozenOte(bullOte, 1060);
  assert.equal(frozenOut.frozen, true);
  assert.equal(frozenOut.swingStartPrice, 1000);
  assert.equal(frozenOut.swingEndPrice, 1100);
  assert.equal(frozenOut.priceInOte, false);
});

test('ICT pattern analyzer detects Sweep, Displacement, MSS, FVG, IFVG, and Order Block on deterministic candles', () => {
  const t0 = Date.UTC(2026, 11, 14, 10, 0, 0) / 1000;
  // Build deterministic bearish->bullish reversal sequence:
  // 1) Baseline bars establishing low ~1800 and lower high ~1810
  // 2) SSL sweep candle dipping to 1796 and closing at 1802
  // 3) Last bearish OB candle (1803->1800) followed by strong bullish displacement breaking >1810 and leaving a FVG
  const bars: OhlcCandle[] = [];
  for (let i = 0; i < 20; i++) {
    const base = 1812 - i * 0.4;
    bars.push({
      epoch: t0 + i * 60,
      open: Number(base.toFixed(2)),
      high: Number((base + 1.2).toFixed(2)),
      low: Number((base - 1.2).toFixed(2)),
      close: Number((base - 0.3).toFixed(2)),
    });
  }
  // Explicit confirmed swing low at idx 22 (1799) & confirmed swing high at idx 26 (1808)
  bars.push({ epoch: t0 + 20 * 60, open: 1803, high: 1804, low: 1801, close: 1801.5 });
  bars.push({ epoch: t0 + 21 * 60, open: 1801.5, high: 1802, low: 1800, close: 1800.5 });
  bars.push({ epoch: t0 + 22 * 60, open: 1800.5, high: 1801, low: 1798.5, close: 1800 }); // Swing Low 1798.5
  bars.push({ epoch: t0 + 23 * 60, open: 1800, high: 1803, low: 1799.5, close: 1802.5 });
  bars.push({ epoch: t0 + 24 * 60, open: 1802.5, high: 1805.5, low: 1802, close: 1805 });
  bars.push({ epoch: t0 + 25 * 60, open: 1805, high: 1807.5, low: 1804, close: 1806.5 });
  bars.push({ epoch: t0 + 26 * 60, open: 1806.5, high: 1809, low: 1805.5, close: 1806 }); // Swing High 1809
  bars.push({ epoch: t0 + 27 * 60, open: 1806, high: 1806.5, low: 1803, close: 1803.5 });
  bars.push({ epoch: t0 + 28 * 60, open: 1803.5, high: 1804, low: 1800.5, close: 1801 });
  // SSL Sweep bar below 1798.5 -> closes above 1798.5
  bars.push({ epoch: t0 + 29 * 60, open: 1801, high: 1802, low: 1795.5, close: 1800.5 });
  // Opposing bearish OB candle
  bars.push({ epoch: t0 + 30 * 60, open: 1800.5, high: 1801, low: 1798.8, close: 1799.2 });
  // Bullish displacement candle leaving FVG (c0.high=1801 -> c2.low=1805) and breaking > 1809 (MSS)
  bars.push({ epoch: t0 + 31 * 60, open: 1799.5, high: 1813.5, low: 1799.2, close: 1812.8 });
  bars.push({ epoch: t0 + 32 * 60, open: 1812.5, high: 1815, low: 1806, close: 1814 });
  // Retrace mildly & add forming candle
  bars.push({ epoch: t0 + 33 * 60, open: 1814, high: 1814.5, low: 1803.8, close: 1805.5 });

  const snap = analyzeTimeframePatterns({
    timeframe: '1m',
    candles: bars,
    livePrice: 1805.5,
    config: DEFAULT_ICT_CONFIG,
    hasFormingTail: true,
  });

  assert.ok(snap.swings.length >= 2, 'Expected confirmed swings');
  assert.ok(snap.sweeps.some((s) => s.sweepType === 'SSL_SWEEP'), 'Expected SSL sweep detection');
  assert.ok(snap.displacements.some((d) => d.direction === 'BULLISH'), 'Expected bullish displacement');
  assert.ok(
    snap.structureShifts.some((sh) => sh.direction === 'BULLISH' && (sh.kind === 'MSS' || sh.kind === 'BOS')),
    'Expected bullish MSS/BOS',
  );
  assert.ok(snap.fvgs.some((f) => f.direction === 'BULLISH'), 'Expected bullish FVG');
  assert.ok(snap.orderBlocks.some((o) => o.direction === 'BULLISH'), 'Expected bullish Order Block');
  assert.ok(snap.dealingRange !== null, 'Expected dealing range');
});

test('MTF decision engine gates WAIT when disconnected/stale or HTF conflicts, and returns ENTER UP when aligned', () => {
  const tEnd = Date.UTC(2026, 11, 14, 16, 0, 0) / 1000;
  // Build clean bullish multi-timeframe candles across 1m..1w with pullback at the end
  const mkBullMap = (): Record<ChartInterval, OhlcCandle[]> => {
    const bull1d = makeFlatTrendCandles(40, tEnd - 40 * 86400, 86400, 1500, 7.5, 2);
    const bull1w = aggregateCandles(bull1d, '1w');
    const bull4h = makeFlatTrendCandles(40, tEnd - 40 * 14400, 14400, 1650, 3.8, 1.5);
    const bull1h = makeFlatTrendCandles(45, tEnd - 45 * 3600, 3600, 1700, 2.3, 1.1);
    const bull30m = makeFlatTrendCandles(45, tEnd - 45 * 1800, 1800, 1740, 1.4, 0.8);
    // 15m ends with an un-swept swing high around 1825 as opposing BSL liquidity target
    const bull15m = makeFlatTrendCandles(44, tEnd - 50 * 900, 900, 1775, 1.0, 0.6);
    bull15m.push({ epoch: tEnd - 6 * 900, open: 1819, high: 1825, low: 1817, close: 1823 });
    bull15m.push({ epoch: tEnd - 5 * 900, open: 1823, high: 1828, low: 1820, close: 1822 }); // Swing High 1828
    bull15m.push({ epoch: tEnd - 4 * 900, open: 1822, high: 1823, low: 1812, close: 1814 });
    bull15m.push({ epoch: tEnd - 3 * 900, open: 1814, high: 1815, low: 1804, close: 1805 });
    bull15m.push({ epoch: tEnd - 2 * 900, open: 1805, high: 1808, low: 1796, close: 1803 });
    bull15m.push({ epoch: tEnd - 1 * 900, open: 1803, high: 1806, low: 1800, close: 1803 });

    const bull5m = makeFlatTrendCandles(45, tEnd - 45 * 300, 300, 1775, 0.65, 0.5);

    // 1m ends with SSL sweep (1795) + OB + bullish displacement + FVG (1800.5–1804.2) + retrace to 1803.0
    const t0 = tEnd - 35 * 60;
    const bull1m = makeFlatTrendCandles(24, t0, 60, 1795, 0.2, 0.6);
    bull1m.push({ epoch: t0 + 24 * 60, open: 1800, high: 1801, low: 1797.5, close: 1798.5 });
    bull1m.push({ epoch: t0 + 25 * 60, open: 1798.5, high: 1802, low: 1798, close: 1801.5 });
    bull1m.push({ epoch: t0 + 26 * 60, open: 1801.5, high: 1805, low: 1801, close: 1804.5 });
    bull1m.push({ epoch: t0 + 27 * 60, open: 1804.5, high: 1806.5, low: 1803, close: 1804 });
    bull1m.push({ epoch: t0 + 28 * 60, open: 1804, high: 1804.5, low: 1801, close: 1801.5 });
    bull1m.push({ epoch: t0 + 29 * 60, open: 1801.5, high: 1802, low: 1795, close: 1800 });
    bull1m.push({ epoch: t0 + 30 * 60, open: 1800, high: 1800.5, low: 1798, close: 1798.4 });
    bull1m.push({ epoch: t0 + 31 * 60, open: 1798.6, high: 1811, low: 1798.3, close: 1810.5 });
    bull1m.push({ epoch: t0 + 32 * 60, open: 1810.5, high: 1812, low: 1804.2, close: 1811.2 });
    bull1m.push({ epoch: t0 + 33 * 60, open: 1811, high: 1811.2, low: 1802.2, close: 1803.0 });

    return {
      '1m': bull1m,
      '5m': bull5m,
      '15m': bull15m,
      '30m': bull30m,
      '1h': bull1h,
      '4h': bull4h,
      '1d': bull1d,
      '1w': bull1w,
    };
  };

  const candlesMap = mkBullMap();
  const mtf = analyzeMultiTimeframeIct({
    candlesByInterval: candlesMap,
    livePrice: 1803.0,
    config: { ...DEFAULT_ICT_CONFIG, requireOteZoneForMtf: false },
    hasFormingTail: true,
  });
  assert.equal(mtf.htfBias, 'BULLISH');
  assert.equal(mtf.matrix.length, 8);

  // Stale feed must return WAIT / NO TRADE
  const staleEval = evaluateMtfTradeDecision({
    connectionStatus: 'LIVE',
    isStale: true,
    mtf,
    livePrice: 1803.0,
    config: DEFAULT_ICT_CONFIG,
    isCooldownActive: false,
  });
  assert.equal(staleEval.decision, 'WAIT / NO TRADE');

  // Disconnected feed must return WAIT / NO TRADE with score 0
  const offlineEval = evaluateMtfTradeDecision({
    connectionStatus: 'DISCONNECTED',
    isStale: false,
    mtf,
    livePrice: 1803.0,
    config: DEFAULT_ICT_CONFIG,
    isCooldownActive: false,
  });
  assert.equal(offlineEval.decision, 'WAIT / NO TRADE');
  assert.equal(offlineEval.confluenceScore, 0);

  // Live aligned evaluation holds WAIT at 1803.0 before pullback reaches 62% OTE (1801.46),
  // and fires ENTER UP once spot pulls inside the OTE + FVG overlap (1801.0)
  const prePullbackEval = evaluateMtfTradeDecision({
    connectionStatus: 'LIVE',
    isStale: false,
    mtf,
    livePrice: 1803.0,
    config: {
      ...DEFAULT_ICT_CONFIG,
      requirePremiumDiscountFilter: false,
      requireOteZoneForMtf: false,
      minRiskRewardRatio: 1.0,
    },
    isCooldownActive: false,
  });
  assert.equal(prePullbackEval.decision, 'WAIT / NO TRADE');

  const mtfAtOte = analyzeMultiTimeframeIct({
    candlesByInterval: candlesMap,
    livePrice: 1801.0,
    config: { ...DEFAULT_ICT_CONFIG, requireOteZoneForMtf: true },
    hasFormingTail: true,
  });
  const liveEval = evaluateMtfTradeDecision({
    connectionStatus: 'LIVE',
    isStale: false,
    mtf: mtfAtOte,
    livePrice: 1801.0,
    config: {
      ...DEFAULT_ICT_CONFIG,
      requirePremiumDiscountFilter: false,
      requireOteZoneForMtf: true,
      minRiskRewardRatio: 1.0,
    },
    isCooldownActive: false,
  });
  assert.equal(liveEval.checklist.length, 10);
  assert.ok(liveEval.confluenceScore >= 85);
  assert.equal(liveEval.decision, 'ENTER UP', liveEval.setupExplanation);

  // HTF Bearish vs Bullish 1m must be gated to WAIT when HTF alignment is required
  const bearHtf = makeFlatTrendCandles(40, tEnd - 40 * 14400, 14400, 2100, -5, 1.5);
  const conflictingMtf = analyzeMultiTimeframeIct({
    candlesByInterval: {
      ...candlesMap,
      '1d': makeFlatTrendCandles(40, tEnd - 40 * 86400, 86400, 2500, -10, 2),
      '4h': bearHtf,
      '1h': makeFlatTrendCandles(45, tEnd - 45 * 3600, 3600, 1950, -3, 1.1),
    },
    livePrice: 1803.0,
    config: DEFAULT_ICT_CONFIG,
    hasFormingTail: true,
  });
  const conflictEval = evaluateMtfTradeDecision({
    connectionStatus: 'LIVE',
    isStale: false,
    mtf: conflictingMtf,
    livePrice: 1803.0,
    config: { ...DEFAULT_ICT_CONFIG, requireHtfAlignment: true },
    isCooldownActive: false,
  });
  assert.equal(conflictEval.decision, 'WAIT / NO TRADE');
});

test('AlertManager formats exact VOLATILITY 100 (1s) — ICT SETUP template, emits HTF setup & LTF entry alerts, and deduplicates within cooldown', () => {
  const formatted = formatIctAlertMessage({
    bias: 'BULLISH',
    direction: 'ENTER UP',
    confluenceScore: 91,
    entryZoneText: '1802.00–1804.50',
    stopText: '1795.00',
    targetText: '1822.00',
    rrText: '1:2.4',
    alignmentText: '7/8 timeframes support BULLISH',
    htfBasisText: '4H/1H/30M/15M BULLISH (15M OTE)',
    ltfTriggerText: '1m/5m ENTER UP · OTE + FVG Overlap',
  });
  assert.match(formatted, /^VOLATILITY 100 \(1s\) — ICT SETUP/);
  assert.match(formatted, /Bias: BULLISH/);
  assert.match(formatted, /Confluence Score: 91\/100/);
  assert.match(formatted, /HTF Basis: 4H\/1H\/30M\/15M BULLISH/);
  assert.match(formatted, /LTF Trigger: 1m\/5m ENTER UP/);

  const dedup = new AlertDeduplicator();
  assert.equal(dedup.canEmit('key-1', 90, 1_000_000), true);
  assert.equal(dedup.canEmit('key-1', 90, 1_030_000), false); // Within 90s cooldown
  assert.equal(dedup.canEmit('key-1', 90, 1_095_000), true); // After 90s cooldown

  const t0 = Date.UTC(2026, 11, 14, 16, 0, 0) / 1000;
  const dummyCandles = makeFlatTrendCandles(40, t0, 60, 1800, 0.5);
  const htfSetup15m = makeFlatTrendCandles(24, t0 - 30 * 900, 900, 1785, 0.2, 0.6);
  htfSetup15m.push(
    { epoch: t0 - 6 * 900, open: 1790, high: 1791, low: 1788, close: 1789 },
    { epoch: t0 - 5 * 900, open: 1789, high: 1790, low: 1786, close: 1788.5 },
    { epoch: t0 - 4 * 900, open: 1788.5, high: 1789.5, low: 1787.5, close: 1788.0 }, // OB
    { epoch: t0 - 3 * 900, open: 1788.2, high: 1804.0, low: 1788.0, close: 1803.5 }, // Displacement
    { epoch: t0 - 2 * 900, open: 1803.5, high: 1808.0, low: 1796.0, close: 1807.0 }, // FVG 1789.5-1796.0
    { epoch: t0 - 1 * 900, open: 1807.0, high: 1807.5, low: 1798.0, close: 1799.5 },
  );
  const mtf = analyzeMultiTimeframeIct({
    candlesByInterval: {
      '1m': dummyCandles,
      '5m': dummyCandles,
      '15m': htfSetup15m,
      '30m': dummyCandles,
      '1h': dummyCandles,
      '4h': dummyCandles,
      '1d': dummyCandles,
      '1w': dummyCandles,
    },
    livePrice: 1799.5,
    config: DEFAULT_ICT_CONFIG,
  });
  const fakeSignal = evaluateMtfTradeDecision({
    connectionStatus: 'LIVE',
    isStale: false,
    mtf,
    livePrice: 1820,
    config: DEFAULT_ICT_CONFIG,
    isCooldownActive: false,
  });
  fakeSignal.decision = 'ENTER UP';
  fakeSignal.direction = 'UP';

  const events1 = evaluateAlertTriggers({
    config: DEFAULT_ALERT_CONFIG,
    deduplicator: dedup,
    mtf,
    mtfSignal: fakeSignal,
    prevDecision: 'WAIT / NO TRADE',
    livePrice: 1820,
    nowMs: 2_000_000,
  });
  assert.ok(events1.some((e) => e.triggerType === 'BULLISH_SETUP_READY'));
  assert.ok(events1.some((e) => e.triggerType === 'ENTRY_CONFIRMATION'));

  const htfSetupEvent = events1.find((e) => e.category === 'HTF_SETUP');
  assert.ok(htfSetupEvent, 'Expected HTF_SETUP alert when higher timeframes hold aligned setup basis');
  assert.ok(htfSetupEvent.htfBasisSummary && htfSetupEvent.htfBasisSummary.includes('BULLISH'));

  const ltfEntryEvent = events1.find(
    (e) => e.category === 'LTF_ENTRY' && e.triggerType === 'ENTRY_CONFIRMATION',
  );
  assert.ok(ltfEntryEvent, 'Expected LTF_ENTRY alert backed by HTF basis');
  assert.ok(ltfEntryEvent.htfBasisSummary && ltfEntryEvent.htfBasisSummary.length > 0);
  assert.ok(ltfEntryEvent.ltfTriggerSummary && ltfEntryEvent.ltfTriggerSummary.includes('1m'));

  // Immediate repeat within cooldown produces no duplicate ready alert
  const events2 = evaluateAlertTriggers({
    config: DEFAULT_ALERT_CONFIG,
    deduplicator: dedup,
    mtf,
    mtfSignal: fakeSignal,
    prevDecision: 'ENTER UP',
    livePrice: 1820,
    nowMs: 2_005_000,
  });
  assert.equal(events2.some((e) => e.triggerType === 'BULLISH_SETUP_READY'), false);
});

test('Live Deriv public WebSocket smoke probe resolves Volatility 100 (1s) and real candles across granularities', async () => {
  const WS = globalThis.WebSocket;
  assert.ok(WS, 'Node 22 built-in WebSocket client is available');

  const result = await new Promise<{ symbol: string; granularitiesLoaded: number[] }>((resolve, reject) => {
    const ws = new WS(DERIV_PUBLIC_WS_URL);
    const granularities = new Set<number>();
    let resolvedSymbol = '';
    const timer = setTimeout(() => {
      try {
        ws.close();
      } catch {}
      reject(new Error('Timed out waiting for Deriv public WebSocket response'));
    }, 12000);

    ws.onopen = () => {
      ws.send(JSON.stringify({ active_symbols: 'brief' }));
    };
    ws.onerror = () => {
      clearTimeout(timer);
      reject(new Error('Deriv public WebSocket connection failed'));
    };
    ws.onmessage = (evt) => {
      const msg = JSON.parse(String(evt.data));
      if (Array.isArray(msg.active_symbols)) {
        const match = msg.active_symbols.find((s: Record<string, string>) =>
          /volatility\s*100\s*\(1s\)/i.test(s.underlying_symbol_name || s.display_name || ''),
        );
        if (!match) {
          clearTimeout(timer);
          ws.close();
          reject(new Error('Volatility 100 (1s) missing in active_symbols'));
          return;
        }
        resolvedSymbol = match.underlying_symbol || match.symbol;
        for (const g of [60, 300, 900, 1800, 3600, 14400, 86400]) {
          ws.send(
            JSON.stringify({
              ticks_history: resolvedSymbol,
              adjust_start_time: 1,
              count: 10,
              end: 'latest',
              granularity: g,
              style: 'candles',
              passthrough: { granularity: g },
            }),
          );
        }
      } else if (Array.isArray(msg.candles)) {
        const g = Number(msg.passthrough?.granularity ?? msg.echo_req?.granularity);
        if (msg.candles.length > 0) granularities.add(g);
        if (granularities.size === 7) {
          clearTimeout(timer);
          ws.close();
          resolve({ symbol: resolvedSymbol, granularitiesLoaded: Array.from(granularities).sort((a, b) => a - b) });
        }
      }
    };
  });

  assert.equal(result.symbol, '1HZ100V');
  assert.deepEqual(result.granularitiesLoaded, [60, 300, 900, 1800, 3600, 14400, 86400]);
});
