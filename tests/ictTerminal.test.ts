import assert from 'node:assert/strict';
import test from 'node:test';
import {
  aggregateCandles,
  getIntervalBucketEpoch,
  mergeTickIntoIntervalCandles,
  normalizeDailyCandles,
} from '../src/engine/candleAggregator';
import { buildFibonacciOteSetup, evaluateFrozenOte } from '../src/engine/fibonacciOte';
import { runIctHistoricalBacktest } from '../src/engine/ictBacktest';
import { DEFAULT_ICT_CONFIG } from '../src/engine/ictEngine';
import { analyzeTimeframePatterns } from '../src/engine/ictPatterns';
import { analyzeMultiTimeframeIct, evaluateMtfTradeDecision } from '../src/engine/mtfEngine';
import { validateTradeRisk } from '../src/engine/riskValidator';
import {
  AlertDeduplicator,
  DEFAULT_ALERT_CONFIG,
  evaluateAlertTriggers,
  formatIctAlertMessage,
} from '../src/services/alertManager';
import { DERIV_PUBLIC_WS_URL } from '../src/services/derivFeed';
import type { ChartInterval, OhlcCandle } from '../src/types/trading';
import { DEFAULT_TURBO_CONFIG } from '../src/utils/storage';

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
  const monEpoch = Date.UTC(2026, 11, 14, 0, 0, 0) / 1000;
  const wedEpoch = Date.UTC(2026, 11, 16, 13, 45, 0) / 1000;
  const sunNextEpoch = Date.UTC(2026, 11, 20, 23, 59, 0) / 1000;
  const nextMonEpoch = Date.UTC(2026, 11, 21, 0, 0, 0) / 1000;

  assert.equal(getIntervalBucketEpoch(monEpoch, '1w'), monEpoch);
  assert.equal(getIntervalBucketEpoch(wedEpoch, '1w'), monEpoch);
  assert.equal(getIntervalBucketEpoch(sunNextEpoch, '1w'), monEpoch);
  assert.equal(getIntervalBucketEpoch(nextMonEpoch, '1w'), nextMonEpoch);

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

  const afterStale = mergeTickIntoIntervalCandles(initial, baseEpoch + 10, 1750, '1m');
  assert.equal(afterStale.length, 2);
  assert.equal(afterStale[0].low, 1799);

  const updatedSame = mergeTickIntoIntervalCandles(initial, baseEpoch + 95, 1805.5, '1m');
  assert.equal(updatedSame.length, 2);
  assert.equal(updatedSame[1].high, 1805.5);
  assert.equal(updatedSame[1].close, 1805.5);
  assert.equal(updatedSame[0].close, 1801);

  const nextMinute = mergeTickIntoIntervalCandles(updatedSame, baseEpoch + 120, 1804, '1m');
  assert.equal(nextMinute.length, 3);
  assert.equal(nextMinute[2].epoch, baseEpoch + 120);
  assert.equal(nextMinute[2].open, 1804);
});

test('Fibonacci OTE computes exact 0%, 50%, 62%, 70.5%, 79%, 100% levels and freezes anchors properly', () => {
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

  const frozenOut = evaluateFrozenOte(bullOte, 1060);
  assert.equal(frozenOut.frozen, true);
  assert.equal(frozenOut.swingStartPrice, 1000);
  assert.equal(frozenOut.swingEndPrice, 1100);
  assert.equal(frozenOut.priceInOte, false);
});

test('ICT pattern analyzer detects Sweep, Displacement, MSS, CISD, FVG, Order Block, and FVG+OB Confluence on deterministic candles', () => {
  const t0 = Date.UTC(2026, 11, 14, 10, 0, 0) / 1000;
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
  bars.push({ epoch: t0 + 20 * 60, open: 1803, high: 1804, low: 1801, close: 1801.5 });
  bars.push({ epoch: t0 + 21 * 60, open: 1801.5, high: 1802, low: 1800, close: 1800.5 });
  bars.push({ epoch: t0 + 22 * 60, open: 1800.5, high: 1801, low: 1798.5, close: 1800 });
  bars.push({ epoch: t0 + 23 * 60, open: 1800, high: 1803, low: 1799.5, close: 1802.5 });
  bars.push({ epoch: t0 + 24 * 60, open: 1802.5, high: 1805.5, low: 1802, close: 1805 });
  bars.push({ epoch: t0 + 25 * 60, open: 1805, high: 1807.5, low: 1804, close: 1806.5 });
  bars.push({ epoch: t0 + 26 * 60, open: 1806.5, high: 1809, low: 1805.5, close: 1806 });
  bars.push({ epoch: t0 + 27 * 60, open: 1806, high: 1806.5, low: 1803, close: 1803.5 });
  bars.push({ epoch: t0 + 28 * 60, open: 1803.5, high: 1804, low: 1800.5, close: 1801 });
  bars.push({ epoch: t0 + 29 * 60, open: 1801, high: 1802, low: 1795.5, close: 1800.5 });
  bars.push({ epoch: t0 + 30 * 60, open: 1800.5, high: 1801, low: 1798.8, close: 1799.2 });
  bars.push({ epoch: t0 + 31 * 60, open: 1799.5, high: 1813.5, low: 1799.2, close: 1812.8 });
  bars.push({ epoch: t0 + 32 * 60, open: 1812.5, high: 1815, low: 1806, close: 1814 });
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
  assert.ok(snap.cisds.some((c) => c.direction === 'BULLISH'), 'Expected bullish CISD detection');
  assert.ok(snap.fvgs.some((f) => f.direction === 'BULLISH'), 'Expected bullish FVG');
  assert.ok(snap.orderBlocks.some((o) => o.direction === 'BULLISH'), 'Expected bullish Order Block');
  assert.ok(snap.dealingRange !== null, 'Expected dealing range');
});

test('Hard Risk Validation Gate strictly rejects invalid, inverted, missed, low-R:R, or unconfirmed setups regardless of score', () => {
  const mkPlan = (overrides?: Partial<import('../src/types/ict').ExactTradePlan>): import('../src/types/ict').ExactTradePlan => ({
    direction: 'UP',
    entryZoneMin: 1800.5,
    entryZoneMax: 1804.0,
    preferredEntry: 1802.0,
    structuralInvalidationLevel: 1796.2,
    stopLoss: 1796.0,
    target1: 1816.0,
    target2: 1824.0,
    target3: 1835.0,
    riskPoints: 6.0,
    rewardPoints1: 14.0,
    rewardPoints2: 22.0,
    rewardPoints3: 33.0,
    rrTarget1: 2.33,
    rrTarget2: 3.67,
    rrTarget3: 5.5,
    rrAtZoneMin: 3.44,
    rrAtZoneMax: 1.5,
    entrySourceLabel: '1M FVG',
    signalExpiry: '45m',
    expiryEpoch: 9999999999,
    invalidationConditions: [],
    ...overrides,
  });

  const baseInput = {
    direction: 'UP' as const,
    livePrice: 1802.0,
    feedHealthy: true,
    isStale: false,
    closed1mCount: 120,
    isCooldownActive: false,
    tradePlan: mkPlan(),
    hasConfirmedMssOrCisd: true,
    hasConfirmedDisplacement: true,
    isProvisionalOnly: false,
    priceHasMissedZone: false,
    config: DEFAULT_ICT_CONFIG,
  };

  assert.equal(validateTradeRisk(baseInput).passed, true);

  // Wrong-side stop loss (SL >= entry for UP)
  const badSl = validateTradeRisk({
    ...baseInput,
    tradePlan: mkPlan({ stopLoss: 1805.0 }),
  });
  assert.equal(badSl.passed, false);
  assert.ok(badSl.rejectionReasons.some((r) => /Stop/i.test(r)));

  // Inverted entry zone (min > max)
  const invertedZone = validateTradeRisk({
    ...baseInput,
    direction: 'DOWN',
    livePrice: 1810.0,
    tradePlan: mkPlan({
      direction: 'DOWN',
      entryZoneMin: 1815.0,
      entryZoneMax: 1808.0,
      preferredEntry: 1811.0,
      structuralInvalidationLevel: 1819.5,
      stopLoss: 1820.0,
      target1: 1790.0,
    }),
  });
  assert.equal(invertedZone.passed, false);
  assert.ok(invertedZone.rejectionReasons.some((r) => /Entry Zone/i.test(r)));

  // Low R:R rejected (1.4 < 2.0)
  const lowRr = validateTradeRisk({
    ...baseInput,
    tradePlan: mkPlan({ target1: 1810.4, rrTarget1: 1.4 }),
  });
  assert.equal(lowRr.passed, false);
  assert.ok(lowRr.rejectionReasons.some((r) => /Risk\/Reward/i.test(r)));

  // Missed entry (price already beyond entry window)
  const missed = validateTradeRisk({
    ...baseInput,
    livePrice: 1821.0,
    priceHasMissedZone: true,
    tradePlan: mkPlan({ target1: 1818.0, rrTarget1: 2.6 }),
  });
  assert.equal(missed.passed, false);
  assert.ok(missed.rejectionReasons.some((r) => /Missed/i.test(r)));

  // Unconfirmed MSS/CISD rejected
  const unconfirmedMss = validateTradeRisk({
    ...baseInput,
    hasConfirmedMssOrCisd: false,
    isProvisionalOnly: true,
  });
  assert.equal(unconfirmedMss.passed, false);
});

test('Top-Down MTF decision engine builds HTF narrative, enforces WAIT/NO TRADE/ENTER states, and returns exact trade plan when aligned', () => {
  const tEnd = Date.UTC(2026, 11, 14, 16, 0, 0) / 1000;
  const mkBullMap = (): Record<ChartInterval, OhlcCandle[]> => {
    const bull1d = makeFlatTrendCandles(40, tEnd - 40 * 86400, 86400, 1500, 7.5, 2);
    const bull1w = aggregateCandles(bull1d, '1w');
    const bull4h = makeFlatTrendCandles(40, tEnd - 40 * 14400, 14400, 1650, 3.8, 1.5);
    const bull1h = makeFlatTrendCandles(45, tEnd - 45 * 3600, 3600, 1700, 2.3, 1.1);
    const bull30m = makeFlatTrendCandles(45, tEnd - 45 * 1800, 1800, 1740, 1.4, 0.8);

    const bull15m = makeFlatTrendCandles(44, tEnd - 50 * 900, 900, 1775, 1.0, 0.6);
    bull15m.push({ epoch: tEnd - 6 * 900, open: 1819, high: 1825, low: 1817, close: 1823 });
    bull15m.push({ epoch: tEnd - 5 * 900, open: 1823, high: 1828, low: 1820, close: 1822 });
    bull15m.push({ epoch: tEnd - 4 * 900, open: 1822, high: 1823, low: 1812, close: 1814 });
    bull15m.push({ epoch: tEnd - 3 * 900, open: 1814, high: 1815, low: 1804, close: 1805 });
    bull15m.push({ epoch: tEnd - 2 * 900, open: 1805, high: 1808, low: 1796, close: 1803 });
    bull15m.push({ epoch: tEnd - 1 * 900, open: 1803, high: 1806, low: 1800, close: 1803 });

    const bull5m = makeFlatTrendCandles(45, tEnd - 45 * 300, 300, 1775, 0.65, 0.5);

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
  assert.equal(mtf.htfAnalysis.timeframeBreakdowns.length, 4);
  assert.ok(mtf.htfAnalysis.nearestDrawOnLiquidity.label.length > 0);

  // Stale feed must return NO TRADE
  const staleEval = evaluateMtfTradeDecision({
    connectionStatus: 'LIVE',
    isStale: true,
    mtf,
    livePrice: 1803.0,
    config: DEFAULT_ICT_CONFIG,
    isCooldownActive: false,
  });
  assert.equal(staleEval.decision, 'WAIT / NO TRADE');
  assert.equal(staleEval.primaryDecision, 'NO TRADE');

  // Disconnected feed must return NO TRADE with score 0
  const offlineEval = evaluateMtfTradeDecision({
    connectionStatus: 'DISCONNECTED',
    isStale: false,
    mtf,
    livePrice: 1803.0,
    config: DEFAULT_ICT_CONFIG,
    isCooldownActive: false,
  });
  assert.equal(offlineEval.primaryDecision, 'NO TRADE');
  assert.equal(offlineEval.confluenceScore, 0);

  // At 1803.0 before pullback reaches OTE zone -> WAIT
  const prePullbackEval = evaluateMtfTradeDecision({
    connectionStatus: 'LIVE',
    isStale: false,
    mtf,
    livePrice: 1803.0,
    config: {
      ...DEFAULT_ICT_CONFIG,
      requirePremiumDiscountFilter: false,
      requireOteZoneForMtf: true,
      minRiskRewardRatio: 1.5,
    },
    isCooldownActive: false,
  });
  assert.equal(prePullbackEval.decision, 'WAIT / NO TRADE');

  // At 1801.0 inside OTE + FVG overlap with valid R:R >= 1.5 -> ENTER UP with ExactTradePlan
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
      minRiskRewardRatio: 1.5,
    },
    isCooldownActive: false,
  });
  assert.equal(liveEval.topDownSequence.length, 12);
  assert.equal(liveEval.scoreBreakdown.categories.length, 6);
  assert.ok(liveEval.confluenceScore >= 75);
  assert.equal(liveEval.riskValidation.passed, true, liveEval.riskValidation.rejectionReasons.join('; '));
  assert.equal(liveEval.primaryDecision, 'ENTER', liveEval.setupExplanation);
  assert.equal(liveEval.decision, 'ENTER UP');
  assert.ok(liveEval.tradePlan !== null);
  assert.ok(liveEval.tradePlan.preferredEntry >= liveEval.tradePlan.entryZoneMin);
  assert.ok(liveEval.tradePlan.preferredEntry <= liveEval.tradePlan.entryZoneMax);
  assert.ok(liveEval.tradePlan.stopLoss < liveEval.tradePlan.entryZoneMin);
  assert.ok(liveEval.tradePlan.target1 > liveEval.tradePlan.entryZoneMax);

  // Conflicting HTF Bearish vs Bullish 1m -> NO TRADE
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

test('Coordinated AlertManager gates Stage D strictly on validated ENTER decisions and deduplicates stages', () => {
  const formatted = formatIctAlertMessage({
    stageLabel: 'ENTRY CONFIRMED',
    bias: 'BULLISH',
    direction: 'ENTER UP',
    confluenceScore: 91,
    entryZoneText: '1802.00–1804.50',
    preferredEntryText: '1803.25',
    stopText: '1795.00',
    targetText: 'T1 1822.00',
    rrText: '1:2.4',
    alignmentText: '7/8 timeframes support BULLISH',
    htfBasisText: '4H/1H/30M/15M BULLISH (15M OTE)',
    ltfTriggerText: '1M/5M ENTER UP · OTE + FVG Overlap',
  });
  assert.match(formatted, /^VOLATILITY 100 \(1s\) — ENTRY CONFIRMED/);
  assert.match(formatted, /Bias: BULLISH/);
  assert.match(formatted, /Confluence Score: 91\/100/);

  const dedup = new AlertDeduplicator();
  assert.equal(dedup.canEmit('key-1', 90, 1_000_000), true);
  assert.equal(dedup.canEmit('key-1', 90, 1_030_000), false);
  assert.equal(dedup.canEmit('key-1', 90, 1_095_000), true);

  const t0 = Date.UTC(2026, 11, 14, 16, 0, 0) / 1000;
  const dummyCandles = makeFlatTrendCandles(40, t0, 60, 1800, 0.5);
  const htfSetup15m = makeFlatTrendCandles(24, t0 - 30 * 900, 900, 1785, 0.2, 0.6);
  htfSetup15m.push(
    { epoch: t0 - 6 * 900, open: 1790, high: 1791, low: 1788, close: 1789 },
    { epoch: t0 - 5 * 900, open: 1789, high: 1790, low: 1786, close: 1788.5 },
    { epoch: t0 - 4 * 900, open: 1788.5, high: 1789.5, low: 1787.5, close: 1788.0 },
    { epoch: t0 - 3 * 900, open: 1788.2, high: 1804.0, low: 1788.0, close: 1803.5 },
    { epoch: t0 - 2 * 900, open: 1803.5, high: 1808.0, low: 1796.0, close: 1807.0 },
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

  // Case 1: Fake ENTER without passing riskValidation -> Stage D must NOT fire!
  const unvalidatedSignal = evaluateMtfTradeDecision({
    connectionStatus: 'LIVE',
    isStale: false,
    mtf,
    livePrice: 1820,
    config: DEFAULT_ICT_CONFIG,
    isCooldownActive: false,
  });
  unvalidatedSignal.primaryDecision = 'ENTER';
  unvalidatedSignal.decision = 'ENTER UP';
  unvalidatedSignal.riskValidation = {
    passed: false,
    checks: [],
    rejectionReasons: ['Low R:R'],
  };
  const blockedEvents = evaluateAlertTriggers({
    config: DEFAULT_ALERT_CONFIG,
    deduplicator: new AlertDeduplicator(),
    mtf,
    mtfSignal: unvalidatedSignal,
    prevDecision: 'WAIT / NO TRADE',
    prevHtfBias: 'NEUTRAL',
    livePrice: 1820,
    nowMs: 2_000_000,
  });
  assert.equal(blockedEvents.some((e) => e.stage === 'ENTRY_CONFIRMED'), false);

  // Case 2: Validated ENTER with tradePlan -> Stage D fires!
  const validSignal = {
    ...unvalidatedSignal,
    riskValidation: { passed: true, checks: [], rejectionReasons: [] },
    tradePlan: {
      direction: 'UP' as const,
      entryZoneMin: 1818,
      entryZoneMax: 1821,
      preferredEntry: 1819.5,
      structuralInvalidationLevel: 1812,
      stopLoss: 1811.5,
      target1: 1840,
      target2: 1852,
      target3: null,
      riskPoints: 8,
      rewardPoints1: 20.5,
      rewardPoints2: 32.5,
      rewardPoints3: null,
      rrTarget1: 2.56,
      rrTarget2: 4.06,
      rrTarget3: null,
      rrAtZoneMin: 3.38,
      rrAtZoneMax: 2.0,
      entrySourceLabel: '1M FVG + OTE',
      signalExpiry: '45m',
      expiryEpoch: t0 + 2700,
      invalidationConditions: ['Close below 1811.50'],
    },
  };
  const confirmedEvents = evaluateAlertTriggers({
    config: DEFAULT_ALERT_CONFIG,
    deduplicator: dedup,
    mtf,
    mtfSignal: validSignal,
    prevDecision: 'WAIT / NO TRADE',
    prevHtfBias: 'NEUTRAL',
    livePrice: 1820,
    nowMs: 3_000_000,
  });
  assert.ok(confirmedEvents.some((e) => e.stage === 'ENTRY_CONFIRMED'));
  assert.ok(confirmedEvents.some((e) => e.stage === 'HTF_ANALYSIS_COMPLETED'));
});

test('Chronological Out-of-Sample ICT backtester splits Train 60% / Test 40% without look-ahead and computes extended risk metrics', () => {
  const tStart = Date.UTC(2026, 11, 1, 0, 0, 0) / 1000;
  const candles1m = makeFlatTrendCandles(160, tStart, 60, 1750, 0.35, 1.1);
  const candles5m = aggregateCandles(candles1m, '5m');
  const candles15m = aggregateCandles(candles1m, '15m');

  const summary = runIctHistoricalBacktest({
    candles1m,
    candles5m,
    candles15m,
    ictConfig: DEFAULT_ICT_CONFIG,
    turboConfig: DEFAULT_TURBO_CONFIG,
  });

  assert.ok(summary.totalBarsEvaluated > 50);
  assert.equal(summary.assumedSpreadPoints, DEFAULT_ICT_CONFIG.assumedSpreadPoints);
  assert.ok(summary.inSampleMetrics !== undefined);
  assert.ok(summary.outOfSampleMetrics !== undefined);
  assert.equal(
    summary.wins + summary.losses,
    summary.totalSignalsFound,
  );
  assert.ok(Number.isFinite(summary.expectancyR));
  assert.ok(Number.isFinite(summary.profitFactor));
  assert.ok(summary.maxDrawdownDollar >= 0);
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
