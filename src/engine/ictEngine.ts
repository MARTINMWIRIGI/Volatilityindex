import { calculateATR } from './indicators';
import type {
  HtfAlignmentStatus,
  HtfBias,
  IctAnalysisSnapshot,
  IctChartMarker,
  IctChecklistItem,
  IctConfig,
  IctConfluenceFactor,
  IctDealingRange,
  IctDecision,
  IctDisplacement,
  IctEqualLevel,
  IctFairValueGap,
  IctLiquiditySweep,
  IctReferenceLevels,
  IctRuleStatus,
  IctSignalEvaluation,
  IctStructureShift,
  IctSwing,
  TimeframeContextSummary,
} from '../types/ict';
import type {
  ChartInterval,
  ConnectionStatus,
  IndicatorSnapshot,
  OhlcCandle,
  TurboConfig,
} from '../types/trading';

export const DEFAULT_ICT_CONFIG: IctConfig = {
  confirmationMode: 'STRICT',
  requireLiquiditySweep: true,
  requireDisplacement: true,
  requireMssOrChoch: true,
  requireFvg: true,
  requireRetracementIntoEntry: true,
  requireHtfAlignment: true,
  requirePremiumDiscountFilter: false,
  useOteConfluence: true,
  requireOteZoneForMtf: false,
  minRiskRewardRatio: 2.0,
  equalLevelToleranceAtr: 0.25,
  sweepMinExceedAtr: 0.08,
  displacementAtrMultiplier: 1.35,
  minBarrierClearanceAtr: 1.25,
  maxSetupAgeBars: 10,
  assumedSpreadPoints: 0.15,
};

function getClosedCandles(candles: OhlcCandle[], hasFormingTail: boolean): OhlcCandle[] {
  if (!hasFormingTail) return candles;
  if (candles.length <= 1) return [];
  return candles.slice(0, -1);
}

function detectConfirmedSwings(closedCandles: OhlcCandle[], left = 3, right = 2): IctSwing[] {
  const swings: IctSwing[] = [];
  if (closedCandles.length < left + right + 1) return swings;

  for (let i = left; i < closedCandles.length - right; i++) {
    const c = closedCandles[i];
    let isHigh = true;
    let isLow = true;

    for (let j = i - left; j <= i + right; j++) {
      if (j === i) continue;
      if (closedCandles[j].high >= c.high) isHigh = false;
      if (closedCandles[j].low <= c.low) isLow = false;
    }

    if (isHigh) {
      let swept = false;
      for (let k = i + right + 1; k < closedCandles.length; k++) {
        if (closedCandles[k].high > c.high) {
          swept = true;
          break;
        }
      }
      swings.push({
        epoch: c.epoch,
        index: i,
        confirmedAtIndex: i + right,
        price: c.high,
        type: 'HIGH',
        label: 'SWING',
        swept,
      });
    }

    if (isLow) {
      let swept = false;
      for (let k = i + right + 1; k < closedCandles.length; k++) {
        if (closedCandles[k].low < c.low) {
          swept = true;
          break;
        }
      }
      swings.push({
        epoch: c.epoch,
        index: i,
        confirmedAtIndex: i + right,
        price: c.low,
        type: 'LOW',
        label: 'SWING',
        swept,
      });
    }
  }

  // Assign HH/LH and HL/LL labels chronologically
  let prevHigh: IctSwing | null = null;
  let prevLow: IctSwing | null = null;
  for (const s of swings) {
    if (s.type === 'HIGH') {
      if (prevHigh) s.label = s.price > prevHigh.price ? 'HH' : 'LH';
      prevHigh = s;
    } else {
      if (prevLow) s.label = s.price > prevLow.price ? 'HL' : 'LL';
      prevLow = s;
    }
  }

  return swings;
}

function detectFairValueGaps(closedCandles: OhlcCandle[], atr: number): IctFairValueGap[] {
  const fvgs: IctFairValueGap[] = [];
  if (closedCandles.length < 5) return fvgs;

  const start = Math.max(2, closedCandles.length - 60);
  const minGapSize = Math.max(0.02, atr * 0.08);

  for (let i = start; i < closedCandles.length; i++) {
    const c0 = closedCandles[i - 2];
    const c1 = closedCandles[i - 1];
    const c2 = closedCandles[i];

    // Bullish FVG: c2.low > c0.high and c1 bullish
    if (c2.low > c0.high && c1.close > c1.open && c2.low - c0.high >= minGapSize) {
      const low = c0.high;
      const high = c2.low;
      const span = high - low;
      let deepestPenetration = high;
      let filled = false;

      for (let k = i + 1; k < closedCandles.length; k++) {
        const bar = closedCandles[k];
        if (bar.low < deepestPenetration) {
          deepestPenetration = Math.max(low, bar.low);
        }
        if (bar.close < low || bar.low <= low) {
          filled = true;
          deepestPenetration = low;
          break;
        }
      }

      const mitigatedPercent = filled
        ? 100
        : Math.max(0, Math.min(100, ((high - deepestPenetration) / span) * 100));
      const status = filled
        ? 'FILLED'
        : mitigatedPercent >= 5
          ? 'PARTIALLY_MITIGATED'
          : 'UNMITIGATED';

      fvgs.push({
        id: `fvg-bull-${c1.epoch}`,
        direction: 'BULLISH',
        low,
        high,
        midpoint: (low + high) / 2,
        createdEpoch: c1.epoch,
        createdBarIndex: i - 1,
        status,
        mitigatedPercent,
        explanation: `Bullish 3-candle imbalance ${low.toFixed(2)}–${high.toFixed(2)} (${status.toLowerCase().replace('_', ' ')}).`,
      });
    }

    // Bearish FVG: c2.high < c0.low and c1 bearish
    if (c2.high < c0.low && c1.close < c1.open && c0.low - c2.high >= minGapSize) {
      const low = c2.high;
      const high = c0.low;
      const span = high - low;
      let highestPenetration = low;
      let filled = false;

      for (let k = i + 1; k < closedCandles.length; k++) {
        const bar = closedCandles[k];
        if (bar.high > highestPenetration) {
          highestPenetration = Math.min(high, bar.high);
        }
        if (bar.close > high || bar.high >= high) {
          filled = true;
          highestPenetration = high;
          break;
        }
      }

      const mitigatedPercent = filled
        ? 100
        : Math.max(0, Math.min(100, ((highestPenetration - low) / span) * 100));
      const status = filled
        ? 'FILLED'
        : mitigatedPercent >= 5
          ? 'PARTIALLY_MITIGATED'
          : 'UNMITIGATED';

      fvgs.push({
        id: `fvg-bear-${c1.epoch}`,
        direction: 'BEARISH',
        low,
        high,
        midpoint: (low + high) / 2,
        createdEpoch: c1.epoch,
        createdBarIndex: i - 1,
        status,
        mitigatedPercent,
        explanation: `Bearish 3-candle imbalance ${low.toFixed(2)}–${high.toFixed(2)} (${status.toLowerCase().replace('_', ' ')}).`,
      });
    }
  }

  return fvgs;
}

function summarizeTimeframeContext(
  timeframe: ChartInterval,
  closedCandles: OhlcCandle[],
): TimeframeContextSummary {
  if (closedCandles.length < 15) {
    return {
      timeframe,
      bias: 'NEUTRAL',
      closedCandleCount: closedCandles.length,
      lastClosedDirection: 'UNAVAILABLE',
      structureLabel: 'Insufficient closed bars',
      nearestBsl: null,
      nearestSsl: null,
      activeFvgCount: 0,
      summary: `Waiting for closed ${timeframe} candles (${closedCandles.length}/15).`,
    };
  }

  const last = closedCandles[closedCandles.length - 1];
  const lastDir: TimeframeContextSummary['lastClosedDirection'] =
    last.close > last.open ? 'BULLISH' : last.close < last.open ? 'BEARISH' : 'DOJI';

  const atrArr = calculateATR(closedCandles, 14);
  const atr =
    atrArr.slice().reverse().find((v): v is number => v !== null) ??
    Math.max(0.5, last.high - last.low);

  const swings = detectConfirmedSwings(closedCandles, 2, 2);
  const highs = swings.filter((s) => s.type === 'HIGH');
  const lows = swings.filter((s) => s.type === 'LOW');
  const fvgs = detectFairValueGaps(closedCandles, atr).filter((f) => f.status !== 'FILLED');

  const h1 = highs[highs.length - 1];
  const h0 = highs[highs.length - 2];
  const l1 = lows[lows.length - 1];
  const l0 = lows[lows.length - 2];

  let bias: HtfBias = 'NEUTRAL';
  let structureLabel = 'Consolidating';

  if (h1 && h0 && l1 && l0) {
    const isHH = h1.price > h0.price;
    const isHL = l1.price > l0.price;
    const isLH = h1.price < h0.price;
    const isLL = l1.price < l0.price;

    if ((isHH && isHL) || (last.close > h1.price && isHL)) {
      bias = 'BULLISH';
      structureLabel = last.close > h1.price ? 'Bullish Expansion (HH/HL)' : 'Bullish (HH/HL)';
    } else if ((isLH && isLL) || (last.close < l1.price && isLH)) {
      bias = 'BEARISH';
      structureLabel = last.close < l1.price ? 'Bearish Expansion (LH/LL)' : 'Bearish (LH/LL)';
    } else if (last.close > h1.price) {
      bias = 'BULLISH';
      structureLabel = `Closed above prior swing high (${h1.price.toFixed(2)})`;
    } else if (last.close < l1.price) {
      bias = 'BEARISH';
      structureLabel = `Closed below prior swing low (${l1.price.toFixed(2)})`;
    } else {
      bias = 'NEUTRAL';
      structureLabel = `Range ${l1.price.toFixed(2)}–${h1.price.toFixed(2)}`;
    }
  } else {
    const lookback = closedCandles.slice(-10);
    const delta = last.close - lookback[0].open;
    if (delta > atr * 0.8) {
      bias = 'BULLISH';
      structureLabel = 'Net upward close sequence';
    } else if (delta < -atr * 0.8) {
      bias = 'BEARISH';
      structureLabel = 'Net downward close sequence';
    }
  }

  const nearestBsl =
    highs
      .filter((s) => !s.swept && s.price > last.close)
      .map((s) => s.price)
      .sort((a, b) => a - b)[0] ?? h1?.price ?? null;

  const nearestSsl =
    lows
      .filter((s) => !s.swept && s.price < last.close)
      .map((s) => s.price)
      .sort((a, b) => b - a)[0] ?? l1?.price ?? null;

  return {
    timeframe,
    bias,
    closedCandleCount: closedCandles.length,
    lastClosedDirection: lastDir,
    structureLabel,
    nearestBsl,
    nearestSsl,
    activeFvgCount: fvgs.length,
    summary: `${timeframe} ${bias} · ${structureLabel}`,
  };
}

function detectEqualLevels(
  swings: IctSwing[],
  closedCandles: OhlcCandle[],
  tolerance: number,
): IctEqualLevel[] {
  const results: IctEqualLevel[] = [];
  const recentHighs = swings.filter((s) => s.type === 'HIGH').slice(-10);
  const recentLows = swings.filter((s) => s.type === 'LOW').slice(-10);

  const findClusters = (items: IctSwing[], type: 'EQH' | 'EQL') => {
    const used = new Set<number>();
    for (let i = 0; i < items.length; i++) {
      if (used.has(i)) continue;
      const cluster = [items[i]];
      for (let j = i + 1; j < items.length; j++) {
        if (used.has(j)) continue;
        if (Math.abs(items[j].price - items[i].price) <= tolerance) {
          cluster.push(items[j]);
          used.add(j);
        }
      }
      if (cluster.length >= 2) {
        used.add(i);
        const avgPrice =
          cluster.reduce((sum, s) => sum + s.price, 0) / cluster.length;
        const maxIdx = Math.max(...cluster.map((s) => s.confirmedAtIndex));
        let swept = false;
        for (let k = maxIdx + 1; k < closedCandles.length; k++) {
          if (type === 'EQH' && closedCandles[k].high > avgPrice + tolerance * 0.5) {
            swept = true;
            break;
          }
          if (type === 'EQL' && closedCandles[k].low < avgPrice - tolerance * 0.5) {
            swept = true;
            break;
          }
        }
        results.push({
          type,
          price: avgPrice,
          epochs: cluster.map((c) => c.epoch),
          touches: cluster.length,
          swept,
          explanation: `${cluster.length} ${type === 'EQH' ? 'equal highs' : 'equal lows'} clustered near ${avgPrice.toFixed(2)} (${swept ? 'swept' : 'resting liquidity'}).`,
        });
      }
    }
  };

  findClusters(recentHighs, 'EQH');
  findClusters(recentLows, 'EQL');
  return results;
}

export function analyzeIctMarket(params: {
  candles1m: OhlcCandle[];
  candles5m: OhlcCandle[];
  candles15m: OhlcCandle[];
  livePrice: number | null;
  config: IctConfig;
  hasFormingTail?: boolean;
}): IctAnalysisSnapshot {
  const {
    candles1m,
    candles5m,
    candles15m,
    livePrice,
    config,
    hasFormingTail = true,
  } = params;

  const closed1m = getClosedCandles(candles1m, hasFormingTail);
  const closed5m = getClosedCandles(candles5m, hasFormingTail);
  const closed15m = getClosedCandles(candles15m, hasFormingTail);

  const timeframe15m = summarizeTimeframeContext('15m', closed15m);
  const timeframe5m = summarizeTimeframeContext('5m', closed5m);
  const timeframe1m = summarizeTimeframeContext('1m', closed1m);

  let htfAlignment: HtfAlignmentStatus = 'NEUTRAL';
  let htfAlignmentExplanation = 'Higher timeframes (5m & 15m) have not established directional alignment.';

  if (timeframe15m.bias === 'BULLISH' && timeframe5m.bias === 'BULLISH') {
    htfAlignment = 'ALIGNED_BULLISH';
    htfAlignmentExplanation = '15m and 5m closed structures are both BULLISH.';
  } else if (timeframe15m.bias === 'BEARISH' && timeframe5m.bias === 'BEARISH') {
    htfAlignment = 'ALIGNED_BEARISH';
    htfAlignmentExplanation = '15m and 5m closed structures are both BEARISH.';
  } else if (
    (timeframe15m.bias === 'BULLISH' && timeframe5m.bias === 'BEARISH') ||
    (timeframe15m.bias === 'BEARISH' && timeframe5m.bias === 'BULLISH')
  ) {
    htfAlignment = 'CONFLICTING';
    htfAlignmentExplanation = `15m (${timeframe15m.bias}) and 5m (${timeframe5m.bias}) disagree.`;
  } else if (timeframe15m.bias !== 'NEUTRAL' || timeframe5m.bias !== 'NEUTRAL') {
    const dom = timeframe15m.bias !== 'NEUTRAL' ? timeframe15m.bias : timeframe5m.bias;
    htfAlignment = dom === 'BULLISH' ? 'ALIGNED_BULLISH' : 'ALIGNED_BEARISH';
    htfAlignmentExplanation = `15m is ${timeframe15m.bias} and 5m is ${timeframe5m.bias} (non-contradictory ${dom} tilt).`;
  }

  const lastClosed1m = closed1m[closed1m.length - 1];
  const refPrice = livePrice ?? lastClosed1m?.close ?? 0;

  const atrSeries = calculateATR(closed1m, 14);
  const atr14 =
    atrSeries.slice().reverse().find((v): v is number => v !== null) ??
    (lastClosed1m ? Math.max(0.5, lastClosed1m.high - lastClosed1m.low) : 1);

  const swings1m = detectConfirmedSwings(closed1m, 3, 2);
  const recentHighSwings = swings1m.filter((s) => s.type === 'HIGH');
  const recentLowSwings = swings1m.filter((s) => s.type === 'LOW');

  const bslLevels = recentHighSwings
    .filter((s) => !s.swept && s.price > refPrice)
    .map((s) => s.price)
    .sort((a, b) => a - b)
    .slice(0, 4);

  const sslLevels = recentLowSwings
    .filter((s) => !s.swept && s.price < refPrice)
    .map((s) => s.price)
    .sort((a, b) => b - a)
    .slice(0, 4);

  const eqTolerance = Math.max(0.05, atr14 * config.equalLevelToleranceAtr);
  const equalLevels = detectEqualLevels(swings1m, closed1m, eqTolerance);

  // Reference Highs/Lows (Previous closed candles + UTC 4h synthetic reference window)
  const prev1m = closed1m[closed1m.length - 1] ?? null;
  const prev5m = closed5m[closed5m.length - 1] ?? null;
  const prev15m = closed15m[closed15m.length - 1] ?? null;

  let utcSessionHigh: number | null = null;
  let utcSessionLow: number | null = null;
  let utcSessionLabel = 'UTC 4h Window (Reference Only)';
  if (lastClosed1m) {
    const windowSec = 4 * 3600;
    const windowStart = Math.floor(lastClosed1m.epoch / windowSec) * windowSec;
    const sessionBars = closed1m.filter((c) => c.epoch >= windowStart);
    if (sessionBars.length > 0) {
      utcSessionHigh = Math.max(...sessionBars.map((b) => b.high));
      utcSessionLow = Math.min(...sessionBars.map((b) => b.low));
      const startHour = new Date(windowStart * 1000).getUTCHours();
      utcSessionLabel = `UTC ${String(startHour).padStart(2, '0')}:00–${String((startHour + 4) % 24).padStart(2, '0')}:00 Reference`;
    }
  }

  const referenceLevels: IctReferenceLevels = {
    prev1mHigh: prev1m?.high ?? null,
    prev1mLow: prev1m?.low ?? null,
    prev5mHigh: prev5m?.high ?? null,
    prev5mLow: prev5m?.low ?? null,
    prev15mHigh: prev15m?.high ?? null,
    prev15mLow: prev15m?.low ?? null,
    utcSessionHigh,
    utcSessionLow,
    utcSessionLabel,
  };

  // Detect Liquidity Sweeps on recent 30 closed 1m candles (strictly confirmed on candle close)
  const sweeps: IctLiquiditySweep[] = [];
  const minSweepExceed = Math.max(0.02, atr14 * config.sweepMinExceedAtr);
  const scanStart = Math.max(10, closed1m.length - 30);

  for (let i = scanStart; i < closed1m.length; i++) {
    const bar = closed1m[i];
    // Eligible prior swings confirmed BEFORE bar i
    const priorLows = recentLowSwings.filter((s) => s.confirmedAtIndex < i && s.index >= i - 80);
    const priorHighs = recentHighSwings.filter((s) => s.confirmedAtIndex < i && s.index >= i - 80);

    // Check SSL sweep (wick below swing low or EQL, closed back above it)
    const candidateSsl = priorLows
      .filter((s) => bar.low < s.price - minSweepExceed && bar.close > s.price)
      .sort((a, b) => b.index - a.index)[0];

    if (candidateSsl) {
      const isEql = equalLevels.some(
        (eq) => eq.type === 'EQL' && Math.abs(eq.price - candidateSsl.price) <= eqTolerance,
      );
      sweeps.push({
        id: `sweep-ssl-${bar.epoch}`,
        direction: 'BULLISH',
        sweepType: 'SSL_SWEEP',
        levelSwept: candidateSsl.price,
        extremePrice: bar.low,
        closePrice: bar.close,
        epoch: bar.epoch,
        barIndex: i,
        sourceLabel: isEql ? 'Equal Lows (EQL)' : 'Sell-Side Liquidity (SSL)',
        explanation: `Wick swept below ${candidateSsl.price.toFixed(2)} to ${bar.low.toFixed(2)} and closed back above at ${bar.close.toFixed(2)}.`,
      });
    }

    // Check BSL sweep (wick above swing high or EQH, closed back below it)
    const candidateBsl = priorHighs
      .filter((s) => bar.high > s.price + minSweepExceed && bar.close < s.price)
      .sort((a, b) => b.index - a.index)[0];

    if (candidateBsl) {
      const isEqh = equalLevels.some(
        (eq) => eq.type === 'EQH' && Math.abs(eq.price - candidateBsl.price) <= eqTolerance,
      );
      sweeps.push({
        id: `sweep-bsl-${bar.epoch}`,
        direction: 'BEARISH',
        sweepType: 'BSL_SWEEP',
        levelSwept: candidateBsl.price,
        extremePrice: bar.high,
        closePrice: bar.close,
        epoch: bar.epoch,
        barIndex: i,
        sourceLabel: isEqh ? 'Equal Highs (EQH)' : 'Buy-Side Liquidity (BSL)',
        explanation: `Wick swept above ${candidateBsl.price.toFixed(2)} to ${bar.high.toFixed(2)} and closed back below at ${bar.close.toFixed(2)}.`,
      });
    }
  }

  // Detect Displacement Candles on recent 30 closed 1m bars
  const displacements: IctDisplacement[] = [];
  for (let i = scanStart; i < closed1m.length; i++) {
    const bar = closed1m[i];
    const body = Math.abs(bar.close - bar.open);
    const range = Math.max(0.0001, bar.high - bar.low);
    const prior10 = closed1m.slice(Math.max(0, i - 10), i);
    const avgBody =
      prior10.length > 0
        ? prior10.reduce((sum, b) => sum + Math.abs(b.close - b.open), 0) / prior10.length
        : body;

    const atrMult = atr14 > 0 ? body / atr14 : 0;
    const isStrongExpansion =
      atrMult >= config.displacementAtrMultiplier && body >= avgBody * 1.4;

    if (isStrongExpansion) {
      if (bar.close > bar.open && bar.close >= bar.low + range * 0.65) {
        displacements.push({
          id: `disp-bull-${bar.epoch}`,
          direction: 'BULLISH',
          epoch: bar.epoch,
          barIndex: i,
          open: bar.open,
          close: bar.close,
          high: bar.high,
          low: bar.low,
          bodySize: body,
          atrMultiple: atrMult,
          explanation: `Bullish displacement body ${body.toFixed(2)} pts (${atrMult.toFixed(2)}x ATR14) with strong high close.`,
        });
      } else if (bar.close < bar.open && bar.close <= bar.high - range * 0.65) {
        displacements.push({
          id: `disp-bear-${bar.epoch}`,
          direction: 'BEARISH',
          epoch: bar.epoch,
          barIndex: i,
          open: bar.open,
          close: bar.close,
          high: bar.high,
          low: bar.low,
          bodySize: body,
          atrMultiple: atrMult,
          explanation: `Bearish displacement body ${body.toFixed(2)} pts (${atrMult.toFixed(2)}x ATR14) with strong low close.`,
        });
      }
    }
  }

  // Detect Market Structure Shifts (MSS / CHOCH) on recent 30 closed 1m candles
  const structureShifts: IctStructureShift[] = [];
  for (let i = scanStart; i < closed1m.length; i++) {
    const bar = closed1m[i];
    const priorHigh = recentHighSwings
      .filter((s) => s.confirmedAtIndex < i)
      .slice(-1)[0];
    const priorLow = recentLowSwings
      .filter((s) => s.confirmedAtIndex < i)
      .slice(-1)[0];

    if (priorHigh && bar.close > priorHigh.price && closed1m[i - 1].close <= priorHigh.price) {
      const hasPriorSslSweep = sweeps.some(
        (sw) => sw.direction === 'BULLISH' && sw.barIndex <= i && i - sw.barIndex <= 10,
      );
      const kind: 'MSS' | 'CHOCH' =
        hasPriorSslSweep || priorHigh.label === 'LH' ? 'MSS' : 'CHOCH';
      structureShifts.push({
        id: `shift-bull-${bar.epoch}`,
        kind,
        direction: 'BULLISH',
        brokenLevel: priorHigh.price,
        epoch: bar.epoch,
        barIndex: i,
        closePrice: bar.close,
        explanation: `Bullish ${kind}: closed at ${bar.close.toFixed(2)} above swing high ${priorHigh.price.toFixed(2)}.`,
      });
    }

    if (priorLow && bar.close < priorLow.price && closed1m[i - 1].close >= priorLow.price) {
      const hasPriorBslSweep = sweeps.some(
        (sw) => sw.direction === 'BEARISH' && sw.barIndex <= i && i - sw.barIndex <= 10,
      );
      const kind: 'MSS' | 'CHOCH' =
        hasPriorBslSweep || priorLow.label === 'HL' ? 'MSS' : 'CHOCH';
      structureShifts.push({
        id: `shift-bear-${bar.epoch}`,
        kind,
        direction: 'BEARISH',
        brokenLevel: priorLow.price,
        epoch: bar.epoch,
        barIndex: i,
        closePrice: bar.close,
        explanation: `Bearish ${kind}: closed at ${bar.close.toFixed(2)} below swing low ${priorLow.price.toFixed(2)}.`,
      });
    }
  }

  // Fair Value Gaps (FVG)
  const fvgs = detectFairValueGaps(closed1m, atr14);
  const activeBullishFvgs = fvgs.filter(
    (f) => f.direction === 'BULLISH' && f.status !== 'FILLED',
  );
  const activeBearishFvgs = fvgs.filter(
    (f) => f.direction === 'BEARISH' && f.status !== 'FILLED',
  );

  // Dealing Range (meaningful swing high & swing low from recent closed 1m/5m structure)
  let dealingRange: IctDealingRange | null = null;
  const recentWindowSwings = swings1m.slice(-12);
  const rangeHighSwing = recentWindowSwings
    .filter((s) => s.type === 'HIGH')
    .sort((a, b) => b.price - a.price)[0];
  const rangeLowSwing = recentWindowSwings
    .filter((s) => s.type === 'LOW')
    .sort((a, b) => a.price - b.price)[0];

  if (rangeHighSwing && rangeLowSwing && rangeHighSwing.price > rangeLowSwing.price) {
    const high = rangeHighSwing.price;
    const low = rangeLowSwing.price;
    const span = high - low;
    const equilibrium = low + span * 0.5;
    const currentPercent = Math.max(0, Math.min(100, ((refPrice - low) / span) * 100));
    const currentZone: IctDealingRange['currentZone'] =
      Math.abs(currentPercent - 50) <= 3
        ? 'EQUILIBRIUM'
        : refPrice < equilibrium
          ? 'DISCOUNT'
          : 'PREMIUM';

    // OTE 61.8% - 78.6% retracement bounds (discount side for UP, premium side for DOWN)
    const oteLow = low + span * 0.214; // 78.6% retracement from high
    const oteHigh = low + span * 0.382; // 61.8% retracement from high

    dealingRange = {
      high,
      low,
      equilibrium,
      premiumStart: equilibrium,
      discountEnd: equilibrium,
      oteHigh,
      oteLow,
      currentZone,
      currentPercent,
      explanation: `Range ${low.toFixed(2)}–${high.toFixed(2)} · 50% EQ at ${equilibrium.toFixed(2)} · Spot in ${currentZone} (${currentPercent.toFixed(1)}%).`,
    };
  }

  // Build visible Chart Markers (capped to recent clean markers so chart stays legible)
  const chartMarkers: IctChartMarker[] = [];

  for (const s of swings1m.slice(-10)) {
    chartMarkers.push({
      id: `mk-swing-${s.epoch}-${s.type}`,
      epoch: s.epoch,
      price: s.price,
      position: s.type === 'HIGH' ? 'aboveBar' : 'belowBar',
      shape: 'circle',
      color: s.type === 'HIGH' ? '#FB7185' : '#34D399',
      text: s.label === 'SWING' ? (s.type === 'HIGH' ? 'SH' : 'SL') : s.label,
      category: 'SWING',
      explanation: `${s.label} confirmed at ${s.price.toFixed(2)}`,
    });
  }

  for (const sw of sweeps.slice(-5)) {
    chartMarkers.push({
      id: `mk-${sw.id}`,
      epoch: sw.epoch,
      price: sw.extremePrice,
      position: sw.direction === 'BULLISH' ? 'belowBar' : 'aboveBar',
      shape: sw.direction === 'BULLISH' ? 'arrowUp' : 'arrowDown',
      color: '#F59E0B',
      text: sw.direction === 'BULLISH' ? 'SSL SWP' : 'BSL SWP',
      category: 'SWEEP',
      explanation: sw.explanation,
    });
  }

  for (const sh of structureShifts.slice(-5)) {
    chartMarkers.push({
      id: `mk-${sh.id}`,
      epoch: sh.epoch,
      price: sh.closePrice,
      position: sh.direction === 'BULLISH' ? 'belowBar' : 'aboveBar',
      shape: sh.direction === 'BULLISH' ? 'arrowUp' : 'arrowDown',
      color: sh.direction === 'BULLISH' ? '#10B981' : '#F43F5E',
      text: sh.kind,
      category: 'MSS',
      explanation: sh.explanation,
    });
  }

  for (const dp of displacements.slice(-5)) {
    chartMarkers.push({
      id: `mk-${dp.id}`,
      epoch: dp.epoch,
      price: dp.close,
      position: dp.direction === 'BULLISH' ? 'belowBar' : 'aboveBar',
      shape: 'square',
      color: dp.direction === 'BULLISH' ? '#38BDF8' : '#E879F9',
      text: 'DISP',
      category: 'DISPLACEMENT',
      explanation: dp.explanation,
    });
  }

  for (const fvg of [...activeBullishFvgs.slice(-3), ...activeBearishFvgs.slice(-3)]) {
    chartMarkers.push({
      id: `mk-${fvg.id}`,
      epoch: fvg.createdEpoch,
      price: fvg.midpoint,
      position: fvg.direction === 'BULLISH' ? 'belowBar' : 'aboveBar',
      shape: 'square',
      color: fvg.direction === 'BULLISH' ? '#2DD4BF' : '#FB923C',
      text: 'FVG',
      category: 'FVG',
      explanation: fvg.explanation,
    });
  }

  chartMarkers.sort((a, b) => a.epoch - b.epoch);

  return {
    analyzedAtEpoch: lastClosed1m?.epoch ?? 0,
    timeframe15m,
    timeframe5m,
    timeframe1m,
    htfAlignment,
    htfAlignmentExplanation,
    swings1m,
    bslLevels,
    sslLevels,
    equalLevels,
    sweeps,
    latestBullishSweep: sweeps.filter((s) => s.direction === 'BULLISH').slice(-1)[0] ?? null,
    latestBearishSweep: sweeps.filter((s) => s.direction === 'BEARISH').slice(-1)[0] ?? null,
    structureShifts,
    latestBullishShift:
      structureShifts.filter((s) => s.direction === 'BULLISH').slice(-1)[0] ?? null,
    latestBearishShift:
      structureShifts.filter((s) => s.direction === 'BEARISH').slice(-1)[0] ?? null,
    displacements,
    latestBullishDisplacement:
      displacements.filter((d) => d.direction === 'BULLISH').slice(-1)[0] ?? null,
    latestBearishDisplacement:
      displacements.filter((d) => d.direction === 'BEARISH').slice(-1)[0] ?? null,
    fvgs,
    activeBullishFvgs,
    activeBearishFvgs,
    dealingRange,
    referenceLevels,
    chartMarkers,
  };
}

export function evaluateIctEntryDecision(params: {
  connectionStatus: ConnectionStatus;
  isStale: boolean;
  candles1m: OhlcCandle[];
  livePrice: number | null;
  indicators: IndicatorSnapshot;
  ict: IctAnalysisSnapshot;
  ictConfig: IctConfig;
  turboConfig: TurboConfig;
  isCooldownActive: boolean;
  todayTrades: number;
  maxDailyTrades: number;
  consecutiveLosses: number;
  maxConsecutiveLosses: number;
  recentAdverseExcursionUp: number | null;
  recentAdverseExcursionDown: number | null;
  hasFormingTail?: boolean;
}): IctSignalEvaluation {
  const {
    connectionStatus,
    isStale,
    candles1m,
    livePrice,
    indicators,
    ict,
    ictConfig,
    turboConfig,
    isCooldownActive,
    todayTrades,
    maxDailyTrades,
    consecutiveLosses,
    maxConsecutiveLosses,
    recentAdverseExcursionUp,
    recentAdverseExcursionDown,
    hasFormingTail = true,
  } = params;

  const closed1m = getClosedCandles(candles1m, hasFormingTail);
  const lastClosedIdx = closed1m.length - 1;
  const lastClosed = closed1m[lastClosedIdx] ?? null;
  const marketPrice = livePrice ?? lastClosed?.close ?? null;
  const atr = indicators.atr14 ?? null;

  const activeFilterOverrides: string[] = [];
  if (ictConfig.confirmationMode !== DEFAULT_ICT_CONFIG.confirmationMode) {
    activeFilterOverrides.push(`Mode: ${ictConfig.confirmationMode}`);
  }
  if (!ictConfig.requireLiquiditySweep) activeFilterOverrides.push('Sweep filter OFF');
  if (!ictConfig.requireDisplacement) activeFilterOverrides.push('Displacement filter OFF');
  if (!ictConfig.requireMssOrChoch) activeFilterOverrides.push('MSS/CHOCH filter OFF');
  if (!ictConfig.requireFvg) activeFilterOverrides.push('FVG filter OFF');
  if (!ictConfig.requireRetracementIntoEntry) activeFilterOverrides.push('Retracement check OFF');
  if (!ictConfig.requireHtfAlignment) activeFilterOverrides.push('HTF check OFF');
  if (ictConfig.requirePremiumDiscountFilter) activeFilterOverrides.push('Premium/Discount filter ON');
  if (ictConfig.displacementAtrMultiplier !== DEFAULT_ICT_CONFIG.displacementAtrMultiplier) {
    activeFilterOverrides.push(`Disp ATR ${ictConfig.displacementAtrMultiplier.toFixed(2)}x`);
  }
  if (ictConfig.equalLevelToleranceAtr !== DEFAULT_ICT_CONFIG.equalLevelToleranceAtr) {
    activeFilterOverrides.push(`EQ Tol ${ictConfig.equalLevelToleranceAtr.toFixed(2)}x`);
  }
  if (ictConfig.sweepMinExceedAtr !== DEFAULT_ICT_CONFIG.sweepMinExceedAtr) {
    activeFilterOverrides.push(`Sweep Min ${ictConfig.sweepMinExceedAtr.toFixed(2)}x`);
  }

  const feedHealthy =
    connectionStatus === 'LIVE' &&
    !isStale &&
    marketPrice !== null &&
    closed1m.length >= 45 &&
    atr !== null;

  // Evaluate recent sequence window for UP & DOWN
  const maxAge = ictConfig.maxSetupAgeBars;
  const bullSweep = ict.latestBullishSweep;
  const bullSweepRecent = Boolean(
    bullSweep && lastClosedIdx - bullSweep.barIndex <= maxAge + 4,
  );
  const bearSweep = ict.latestBearishSweep;
  const bearSweepRecent = Boolean(
    bearSweep && lastClosedIdx - bearSweep.barIndex <= maxAge + 4,
  );

  const bullDisp = ict.latestBullishDisplacement;
  const bullDispRecent = Boolean(
    bullDisp &&
      lastClosedIdx - bullDisp.barIndex <= maxAge &&
      (!bullSweep || !ictConfig.requireLiquiditySweep || bullDisp.barIndex >= bullSweep.barIndex),
  );
  const bearDisp = ict.latestBearishDisplacement;
  const bearDispRecent = Boolean(
    bearDisp &&
      lastClosedIdx - bearDisp.barIndex <= maxAge &&
      (!bearSweep || !ictConfig.requireLiquiditySweep || bearDisp.barIndex >= bearSweep.barIndex),
  );

  const bullShift = ict.latestBullishShift;
  const bullShiftRecent = Boolean(
    bullShift &&
      lastClosedIdx - bullShift.barIndex <= maxAge &&
      (!bullSweep || !ictConfig.requireLiquiditySweep || bullShift.barIndex >= bullSweep.barIndex),
  );
  const bearShift = ict.latestBearishShift;
  const bearShiftRecent = Boolean(
    bearShift &&
      lastClosedIdx - bearShift.barIndex <= maxAge &&
      (!bearSweep || !ictConfig.requireLiquiditySweep || bearShift.barIndex >= bearSweep.barIndex),
  );

  const bullFvg =
    ict.activeBullishFvgs
      .filter((f) => lastClosedIdx - f.createdBarIndex <= maxAge + 4)
      .slice(-1)[0] ?? null;
  const bearFvg =
    ict.activeBearishFvgs
      .filter((f) => lastClosedIdx - f.createdBarIndex <= maxAge + 4)
      .slice(-1)[0] ?? null;

  // Fallback retracement area when FVG filter disabled & Standard mode
  const dr = ict.dealingRange;
  const bullEntryZone = bullFvg
    ? { low: bullFvg.low, high: bullFvg.high, label: 'Bullish FVG' }
    : !ictConfig.requireFvg && dr
      ? { low: dr.oteLow, high: dr.oteHigh, label: 'Discount / OTE Area' }
      : null;

  const bearEntryZone = bearFvg
    ? { low: bearFvg.low, high: bearFvg.high, label: 'Bearish FVG' }
    : !ictConfig.requireFvg && dr
      ? {
          low: dr.high - (dr.oteHigh - dr.low),
          high: dr.high - (dr.oteLow - dr.low),
          label: 'Premium / OTE Area',
        }
      : null;

  const priceInBullZone = Boolean(
    marketPrice !== null &&
      bullEntryZone &&
      marketPrice >= bullEntryZone.low - (atr ?? 0) * 0.15 &&
      marketPrice <= bullEntryZone.high + (atr ?? 0) * 0.15,
  );
  const priceInBearZone = Boolean(
    marketPrice !== null &&
      bearEntryZone &&
      marketPrice >= bearEntryZone.low - (atr ?? 0) * 0.15 &&
      marketPrice <= bearEntryZone.high + (atr ?? 0) * 0.15,
  );

  // HTF non-contradiction check (cannot rely solely on 1m)
  const htfBullOk =
    ict.timeframe15m.bias !== 'BEARISH' &&
    ict.timeframe5m.bias !== 'BEARISH' &&
    (ictConfig.confirmationMode === 'STRICT'
      ? ict.timeframe15m.bias === 'BULLISH' || ict.timeframe5m.bias === 'BULLISH'
      : true);

  const htfBearOk =
    ict.timeframe15m.bias !== 'BULLISH' &&
    ict.timeframe5m.bias !== 'BULLISH' &&
    (ictConfig.confirmationMode === 'STRICT'
      ? ict.timeframe15m.bias === 'BEARISH' || ict.timeframe5m.bias === 'BEARISH'
      : true);

  // Premium / Discount filter (optional or strict)
  const pdBullOk = !ictConfig.requirePremiumDiscountFilter || (dr ? dr.currentZone !== 'PREMIUM' : true);
  const pdBearOk = !ictConfig.requirePremiumDiscountFilter || (dr ? dr.currentZone !== 'DISCOUNT' : true);

  // Deriv Turbo contract compatibility & barrier clearance
  const turboConfigured =
    turboConfig.stake > 0 &&
    turboConfig.payoutPerPoint > 0 &&
    turboConfig.durationMinutes > 0 &&
    (turboConfig.barrierInputMode === 'distance'
      ? turboConfig.barrierDistance > 0
      : turboConfig.barrierPrice > 0);

  const computeBarrierForDir = (dir: 'UP' | 'DOWN') => {
    if (marketPrice === null || !turboConfigured) {
      return { price: null, dist: null, ok: false, status: 'NOT_CONFIGURED' as const };
    }
    const bPrice =
      turboConfig.barrierInputMode === 'distance'
        ? dir === 'UP'
          ? marketPrice - turboConfig.barrierDistance
          : marketPrice + turboConfig.barrierDistance
        : turboConfig.barrierPrice;
    const dist = dir === 'UP' ? marketPrice - bPrice : bPrice - marketPrice;
    const minReqAtr = (atr ?? 1) * ictConfig.minBarrierClearanceAtr;
    const adverse = dir === 'UP' ? recentAdverseExcursionUp : recentAdverseExcursionDown;
    const adequate =
      dist > 0 &&
      dist >= minReqAtr &&
      (adverse === null || dist >= adverse * 1.05);
    return {
      price: bPrice,
      dist: Math.max(0, dist),
      ok: adequate,
      status: adequate ? ('ADEQUATE' as const) : ('INSUFFICIENT' as const),
    };
  };

  const riskNotLocked =
    !isCooldownActive &&
    todayTrades < maxDailyTrades &&
    consecutiveLosses < maxConsecutiveLosses;

  const upBarrierInfo = computeBarrierForDir('UP');
  const downBarrierInfo = computeBarrierForDir('DOWN');

  const upDirectionMatchesTurbo = turboConfig.direction === 'UP';
  const downDirectionMatchesTurbo = turboConfig.direction === 'DOWN';

  const ruleStatus = (required: boolean, met: boolean): IctRuleStatus =>
    !required ? 'NOT APPLICABLE' : met ? 'CONFIRMED' : 'NOT CONFIRMED';

  const upChecklistRaw = [
    {
      id: 'sweep',
      label: '1. Liquidity Event (SSL / BSL Sweep)',
      mandatory: ictConfig.requireLiquiditySweep,
      met: bullSweepRecent,
      oppMet: bearSweepRecent,
      detail: bullSweepRecent && bullSweep ? bullSweep.explanation : 'No recent confirmed SSL sweep on closed 1m bar.',
    },
    {
      id: 'displacement',
      label: '2. Displacement Expansion',
      mandatory: ictConfig.requireDisplacement,
      met: bullDispRecent,
      oppMet: bearDispRecent,
      detail: bullDispRecent && bullDisp ? bullDisp.explanation : 'No confirmed bullish displacement candle.',
    },
    {
      id: 'mss',
      label: '3. Confirmed MSS / CHOCH',
      mandatory: ictConfig.requireMssOrChoch,
      met: bullShiftRecent,
      oppMet: bearShiftRecent,
      detail: bullShiftRecent && bullShift ? bullShift.explanation : 'No confirmed 1m bullish MSS or CHOCH close.',
    },
    {
      id: 'fvg',
      label: '4. Valid Entry FVG / Area',
      mandatory: ictConfig.requireFvg,
      met: Boolean(bullFvg),
      oppMet: Boolean(bearFvg),
      detail: bullFvg ? bullFvg.explanation : 'No unmitigated bullish 1m FVG available.',
    },
    {
      id: 'retrace',
      label: '5. Retracement Into Entry Zone',
      mandatory: ictConfig.requireRetracementIntoEntry,
      met: priceInBullZone,
      oppMet: priceInBearZone,
      detail: bullEntryZone
        ? `Entry zone ${bullEntryZone.low.toFixed(2)}–${bullEntryZone.high.toFixed(2)} (${priceInBullZone ? 'price inside zone' : 'waiting for retracement'}).`
        : 'No active retracement zone defined.',
    },
    {
      id: 'htf',
      label: '6. 5m & 15m Context Non-Contradictory',
      mandatory: ictConfig.requireHtfAlignment,
      met: htfBullOk && pdBullOk,
      oppMet: htfBearOk && pdBearOk,
      detail: `15m: ${ict.timeframe15m.bias} · 5m: ${ict.timeframe5m.bias}${ictConfig.requirePremiumDiscountFilter && dr ? ` · Zone: ${dr.currentZone}` : ''}`,
    },
    {
      id: 'risk_barrier',
      label: '7. Risk Limits & Turbo Barrier Clearance',
      mandatory: true,
      met: riskNotLocked && turboConfigured && upDirectionMatchesTurbo && upBarrierInfo.ok,
      oppMet: riskNotLocked && turboConfigured && downDirectionMatchesTurbo && downBarrierInfo.ok,
      detail: !riskNotLocked
        ? 'Risk cooldown or daily trade/loss limit reached.'
        : !turboConfigured
          ? 'Configure stake, payout, duration, and barrier.'
          : `Turbo ${turboConfig.direction} · Clearance ${upDirectionMatchesTurbo ? upBarrierInfo.dist?.toFixed(2) ?? '—' : downBarrierInfo.dist?.toFixed(2) ?? '—'} pts`,
    },
  ];

  // Determine UP / DOWN technical readiness before risk/barrier gate for exact WAIT diagnostics
  const upTechConfirmed = upChecklistRaw
    .slice(0, 6)
    .every((r) => !r.mandatory || r.met);
  const downTechConfirmed = upChecklistRaw
    .slice(0, 6)
    .every((r) => !r.mandatory || r.oppMet);

  const upAllConfirmed =
    feedHealthy && upTechConfirmed && upChecklistRaw[6].met;
  const downAllConfirmed =
    feedHealthy && downTechConfirmed && upChecklistRaw[6].oppMet;

  let decision: IctDecision = 'WAIT / NO TRADE';
  let setupDirection: 'UP' | 'DOWN' | 'NEUTRAL' = 'NEUTRAL';

  if (upAllConfirmed && !downAllConfirmed) {
    decision = 'ENTER UP';
    setupDirection = 'UP';
  } else if (downAllConfirmed && !upAllConfirmed) {
    decision = 'ENTER DOWN';
    setupDirection = 'DOWN';
  } else {
    decision = 'WAIT / NO TRADE';
    // Choose dominant lean for checklist inspection
    const upCount = upChecklistRaw.filter((r) => r.mandatory && r.met).length;
    const downCount = upChecklistRaw.filter((r) => r.mandatory && r.oppMet).length;
    if (upCount > downCount && upCount > 0) setupDirection = 'UP';
    else if (downCount > upCount && downCount > 0) setupDirection = 'DOWN';
    else setupDirection = turboConfig.direction;
  }

  const isUpLean = setupDirection !== 'DOWN';

  const checklist: IctChecklistItem[] = upChecklistRaw.map((r) => {
    const upSt = ruleStatus(r.mandatory, r.met);
    const downSt = ruleStatus(r.mandatory, r.oppMet);
    const activeDetail = isUpLean
      ? r.detail
      : r.id === 'sweep'
        ? bearSweepRecent && bearSweep
          ? bearSweep.explanation
          : 'No recent confirmed BSL sweep on closed 1m bar.'
        : r.id === 'displacement'
          ? bearDispRecent && bearDisp
            ? bearDisp.explanation
            : 'No confirmed bearish displacement candle.'
          : r.id === 'mss'
            ? bearShiftRecent && bearShift
              ? bearShift.explanation
              : 'No confirmed 1m bearish MSS or CHOCH close.'
            : r.id === 'fvg'
              ? bearFvg
                ? bearFvg.explanation
                : 'No unmitigated bearish 1m FVG available.'
              : r.id === 'retrace'
                ? bearEntryZone
                  ? `Entry zone ${bearEntryZone.low.toFixed(2)}–${bearEntryZone.high.toFixed(2)} (${priceInBearZone ? 'price inside zone' : 'waiting for retracement'}).`
                  : 'No active retracement zone defined.'
                : r.detail;

    return {
      id: r.id,
      label: r.label,
      mandatory: r.mandatory,
      upStatus: upSt,
      downStatus: downSt,
      activeStatus: isUpLean ? upSt : downSt,
      detail: activeDetail,
    };
  });

  // Explicit WAIT diagnostic reason
  let missingConditionReason = '';
  if (!feedHealthy) {
    missingConditionReason =
      connectionStatus !== 'LIVE' || isStale
        ? `WAIT — market feed is ${isStale ? 'STALE' : connectionStatus}; all entries locked until live streaming resumes.`
        : `WAIT — insufficient closed 1m candles (${closed1m.length}/45 minimum) for reliable ICT structure.`;
  } else if (decision === 'ENTER UP') {
    missingConditionReason = 'All mandatory bullish ICT rules, HTF context, and Deriv Turbo barrier checks are confirmed.';
  } else if (decision === 'ENTER DOWN') {
    missingConditionReason = 'All mandatory bearish ICT rules, HTF context, and Deriv Turbo barrier checks are confirmed.';
  } else if ((upTechConfirmed && !upBarrierInfo.ok) || (downTechConfirmed && !downBarrierInfo.ok)) {
    missingConditionReason =
      'WAIT — INSUFFICIENT BARRIER CLEARANCE relative to ATR14 and recent adverse excursion.';
  } else if (
    (isUpLean && !upDirectionMatchesTurbo && upTechConfirmed) ||
    (!isUpLean && !downDirectionMatchesTurbo && downTechConfirmed)
  ) {
    missingConditionReason = `WAIT — technical ${setupDirection} setup formed, but configured Deriv Turbo direction is ${turboConfig.direction}.`;
  } else {
    const failed = checklist.filter((c) => c.mandatory && c.activeStatus === 'NOT CONFIRMED');
    const confirmedNames = checklist
      .filter((c) => c.mandatory && c.activeStatus === 'CONFIRMED')
      .map((c) => c.label.replace(/^\d+\.\s*/, ''));
    const failedNames = failed.map((c) => c.label.replace(/^\d+\.\s*/, ''));

    if (confirmedNames.length > 0 && failedNames.length > 0) {
      missingConditionReason = `WAIT — ${confirmedNames.slice(0, 2).join(' & ')} present, but missing ${failedNames.join(', ')}.`;
    } else {
      missingConditionReason = `WAIT — missing ${failedNames.join(', ') || 'valid ICT setup sequence'}.`;
    }
  }

  // Build confluence score (0-100) — NEVER overrides failed mandatory conditions
  const activeSweep = isUpLean ? bullSweepRecent : bearSweepRecent;
  const activeDisp = isUpLean ? bullDispRecent : bearDispRecent;
  const activeShift = isUpLean ? bullShiftRecent : bearShiftRecent;
  const activeFvgMet = isUpLean ? Boolean(bullFvg) : Boolean(bearFvg);
  const activeRetrace = isUpLean ? priceInBullZone : priceInBearZone;
  const activeHtfAligned = isUpLean
    ? ict.htfAlignment === 'ALIGNED_BULLISH'
    : ict.htfAlignment === 'ALIGNED_BEARISH';
  const activeHtfNonConflict = isUpLean ? htfBullOk : htfBearOk;
  const activeZoneFav = dr
    ? isUpLean
      ? dr.currentZone === 'DISCOUNT'
      : dr.currentZone === 'PREMIUM'
    : false;
  const oteConfluenceActive = Boolean(
    ictConfig.useOteConfluence &&
      dr &&
      marketPrice !== null &&
      (isUpLean
        ? marketPrice >= dr.oteLow && marketPrice <= dr.oteHigh
        : marketPrice >= dr.high - (dr.oteHigh - dr.low) &&
          marketPrice <= dr.high - (dr.oteLow - dr.low)),
  );
  const activeBarrierOk = isUpLean ? upBarrierInfo.ok : downBarrierInfo.ok;

  const confluenceFactors: IctConfluenceFactor[] = [
    {
      id: 'cf-htf',
      label: '5m & 15m Context Alignment',
      points: activeHtfAligned ? 20 : activeHtfNonConflict ? 10 : 0,
      maxPoints: 20,
      detail: ict.htfAlignmentExplanation,
    },
    {
      id: 'cf-sweep',
      label: 'Liquidity Sweep Confirmation',
      points: activeSweep ? 18 : 0,
      maxPoints: 18,
      detail: activeSweep ? 'Valid recent sweep on closed bar' : 'No recent sweep',
    },
    {
      id: 'cf-disp',
      label: 'Displacement Impulse',
      points: activeDisp ? 15 : 0,
      maxPoints: 15,
      detail: activeDisp ? 'ATR-qualified expansion candle' : 'No displacement',
    },
    {
      id: 'cf-mss',
      label: 'Confirmed MSS / CHOCH',
      points: activeShift ? 15 : 0,
      maxPoints: 15,
      detail: activeShift ? 'Closed break of structural swing' : 'No structure shift',
    },
    {
      id: 'cf-fvg',
      label: 'Valid FVG & Retracement',
      points: (activeFvgMet ? 10 : 0) + (activeRetrace ? 7 : 0),
      maxPoints: 17,
      detail: `${activeFvgMet ? 'Active FVG' : 'No FVG'} · ${activeRetrace ? 'Price inside zone' : 'Outside zone'}`,
    },
    {
      id: 'cf-zone',
      label: 'Dealing Range & OTE Confluence',
      points: (activeZoneFav ? 5 : 0) + (oteConfluenceActive ? 5 : 0),
      maxPoints: 10,
      detail: `${dr ? dr.currentZone : 'No range'}${oteConfluenceActive ? ' + OTE 61.8–78.6%' : ''}`,
    },
    {
      id: 'cf-barrier',
      label: 'Turbo Barrier Clearance',
      points: activeBarrierOk ? 5 : 0,
      maxPoints: 5,
      detail: activeBarrierOk ? 'Clearance exceeds volatility buffer' : 'Insufficient or unconfigured',
    },
  ];

  const confluenceScore = feedHealthy
    ? confluenceFactors.reduce((sum, f) => sum + f.points, 0)
    : 0;

  const activeEntryZone = isUpLean ? bullEntryZone : bearEntryZone;
  const invalidationLevel = isUpLean
    ? bullSweep?.extremePrice ?? bullFvg?.low ?? dr?.low ?? null
    : bearSweep?.extremePrice ?? bearFvg?.high ?? dr?.high ?? null;

  const liquidityTarget = isUpLean
    ? ict.bslLevels[0] ?? ict.referenceLevels.prev5mHigh ?? null
    : ict.sslLevels[0] ?? ict.referenceLevels.prev5mLow ?? null;
  const nextOpposingLiquidity = isUpLean
    ? ict.bslLevels[1] ?? ict.referenceLevels.utcSessionHigh ?? null
    : ict.sslLevels[1] ?? ict.referenceLevels.utcSessionLow ?? null;

  const barrierInfo = turboConfig.direction === 'UP' ? upBarrierInfo : downBarrierInfo;
  const setupExpiryCondition = invalidationLevel !== null
    ? isUpLean
      ? `Invalidated if a 1m candle closes below ${invalidationLevel.toFixed(2)} (sweep/FVG low) or if no entry triggers within ${maxAge} bars.`
      : `Invalidated if a 1m candle closes above ${invalidationLevel.toFixed(2)} (sweep/FVG high) or if no entry triggers within ${maxAge} bars.`
    : 'Invalidated if HTF context flips or feed becomes stale.';

  return {
    decision,
    setupDirection,
    marketPrice,
    proposedEntryZone: activeEntryZone,
    invalidationLevel,
    liquidityTarget,
    nextOpposingLiquidity,
    sweepLevel: isUpLean ? bullSweep?.levelSwept ?? null : bearSweep?.levelSwept ?? null,
    mssLevel: isUpLean ? bullShift?.brokenLevel ?? null : bearShift?.brokenLevel ?? null,
    activeFvg: isUpLean ? bullFvg : bearFvg,
    htfAlignment: ict.htfAlignment,
    htfSummary: ict.htfAlignmentExplanation,
    barrierPrice: barrierInfo.price,
    barrierDistancePoints: barrierInfo.dist,
    barrierClearanceStatus: barrierInfo.status,
    barrierRiskNote:
      'A technically valid ICT price-action setup can still lose a Deriv Turbo contract if price touches or crosses the knock-out barrier at any single tick during the contract duration.',
    signalTimestampMs: Date.now(),
    signalCandleEpoch: lastClosed?.epoch ?? null,
    candleTimeframe: '1m',
    setupExpiryCondition,
    missingConditionReason,
    checklist,
    confluenceScore,
    confluenceFactors,
    oteConfluenceActive,
    feedHealthy,
    activeFilterOverrides,
  };
}
