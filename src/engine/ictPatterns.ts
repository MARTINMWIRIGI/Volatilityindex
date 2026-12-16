import { detectConfirmedFibonacciOte } from './fibonacciOte';
import { calculateATR } from './indicators';
import type {
  FvgObConfluence,
  HtfBias,
  IctChartMarker,
  IctCisd,
  IctConfig,
  IctDealingRange,
  IctDisplacement,
  IctEqualLevel,
  IctFairValueGap,
  IctInverseFvg,
  IctLiquiditySweep,
  IctOrderBlock,
  IctStructureShift,
  IctSwing,
  TimeframePatternSnapshot,
  ZoneLifecycleState,
} from '../types/ict';
import type { ChartInterval, OhlcCandle } from '../types/trading';

function getClosedSlice(candles: OhlcCandle[], hasFormingTail: boolean): OhlcCandle[] {
  if (!hasFormingTail) return candles;
  return candles.length > 1 ? candles.slice(0, -1) : [];
}

function detectSwingsForTimeframe(
  timeframe: ChartInterval,
  closedCandles: OhlcCandle[],
  left = 2,
  right = 2,
): IctSwing[] {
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
        timeframe,
        confirmationState: 'CONFIRMED',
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
        timeframe,
        confirmationState: 'CONFIRMED',
      });
    }
  }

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

function detectEqualLevelsForTimeframe(
  timeframe: ChartInterval,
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
        const avgPrice = cluster.reduce((s, x) => s + x.price, 0) / cluster.length;
        const maxIdx = Math.max(...cluster.map((x) => x.confirmedAtIndex));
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
          timeframe,
          explanation: `${timeframe} ${cluster.length} ${type} near ${avgPrice.toFixed(2)} (${swept ? 'swept' : 'resting'}).`,
        });
      }
    }
  };

  findClusters(recentHighs, 'EQH');
  findClusters(recentLows, 'EQL');
  return results;
}

/**
 * Detects 3-candle FVGs AND Inverse Fair Value Gaps (IFVG) when a filled FVG is closed through
 * forcefully in the opposite direction, flipping polarity into opposing S/R imbalance.
 */
function detectFvgsAndInverseFvgs(
  timeframe: ChartInterval,
  closedCandles: OhlcCandle[],
  atr: number,
): { fvgs: IctFairValueGap[]; inverseFvgs: IctInverseFvg[] } {
  const fvgs: IctFairValueGap[] = [];
  const inverseFvgs: IctInverseFvg[] = [];
  if (closedCandles.length < 6) return { fvgs, inverseFvgs };

  const start = Math.max(2, closedCandles.length - 80);
  const minGapSize = Math.max(0.02, atr * 0.08);

  for (let i = start; i < closedCandles.length; i++) {
    const c0 = closedCandles[i - 2];
    const c1 = closedCandles[i - 1];
    const c2 = closedCandles[i];

    // Bullish FVG
    if (c2.low > c0.high && c1.close > c1.open && c2.low - c0.high >= minGapSize) {
      const low = c0.high;
      const high = c2.low;
      const span = high - low;
      let deepest = high;
      let filled = false;
      let invertedIdx: number | null = null;

      for (let k = i + 1; k < closedCandles.length; k++) {
        const bar = closedCandles[k];
        if (bar.low < deepest) deepest = Math.max(low, bar.low);
        if (bar.low <= low || bar.close < low) {
          filled = true;
          deepest = low;
          if (bar.close < low && bar.open > bar.close) {
            invertedIdx = k;
          }
          break;
        }
      }

      const mitigatedPercent = filled
        ? 100
        : Math.max(0, Math.min(100, ((high - deepest) / span) * 100));
      const status = filled
        ? 'FILLED'
        : mitigatedPercent >= 5
          ? 'PARTIALLY_MITIGATED'
          : 'UNMITIGATED';

      fvgs.push({
        id: `fvg-${timeframe}-bull-${c1.epoch}`,
        timeframe,
        direction: 'BULLISH',
        low,
        high,
        midpoint: (low + high) / 2,
        createdEpoch: c1.epoch,
        createdBarIndex: i - 1,
        status,
        mitigatedPercent,
        confirmed: 'CONFIRMED',
        invalidationCondition: `Invalidated if ${timeframe} closes below ${low.toFixed(2)}.`,
        explanation: `${timeframe} Bullish FVG ${low.toFixed(2)}–${high.toFixed(2)} (${status.toLowerCase().replace('_', ' ')}).`,
      });

      if (invertedIdx !== null) {
        let ifvgStatus: ZoneLifecycleState = 'ACTIVE';
        for (let m = invertedIdx + 1; m < closedCandles.length; m++) {
          const b = closedCandles[m];
          if (b.close > high) {
            ifvgStatus = 'INVALIDATED';
            break;
          }
          if (b.high >= low && b.close <= high) {
            ifvgStatus = 'MITIGATED';
          }
        }
        if (ifvgStatus !== 'INVALIDATED') {
          inverseFvgs.push({
            id: `ifvg-${timeframe}-bear-${c1.epoch}`,
            timeframe,
            originalDirection: 'BULLISH',
            direction: 'BEARISH',
            low,
            high,
            midpoint: (low + high) / 2,
            createdEpoch: c1.epoch,
            invertedEpoch: closedCandles[invertedIdx].epoch,
            status: ifvgStatus,
            confirmed: 'CONFIRMED',
            invalidationCondition: `Invalidated if ${timeframe} candle closes back above ${high.toFixed(2)}.`,
            explanation: `${timeframe} Bearish IFVG ${low.toFixed(2)}–${high.toFixed(2)} (prior bullish FVG violated down).`,
          });
        }
      }
    }

    // Bearish FVG
    if (c2.high < c0.low && c1.close < c1.open && c0.low - c2.high >= minGapSize) {
      const low = c2.high;
      const high = c0.low;
      const span = high - low;
      let highest = low;
      let filled = false;
      let invertedIdx: number | null = null;

      for (let k = i + 1; k < closedCandles.length; k++) {
        const bar = closedCandles[k];
        if (bar.high > highest) highest = Math.min(high, bar.high);
        if (bar.high >= high || bar.close > high) {
          filled = true;
          highest = high;
          if (bar.close > high && bar.close > bar.open) {
            invertedIdx = k;
          }
          break;
        }
      }

      const mitigatedPercent = filled
        ? 100
        : Math.max(0, Math.min(100, ((highest - low) / span) * 100));
      const status = filled
        ? 'FILLED'
        : mitigatedPercent >= 5
          ? 'PARTIALLY_MITIGATED'
          : 'UNMITIGATED';

      fvgs.push({
        id: `fvg-${timeframe}-bear-${c1.epoch}`,
        timeframe,
        direction: 'BEARISH',
        low,
        high,
        midpoint: (low + high) / 2,
        createdEpoch: c1.epoch,
        createdBarIndex: i - 1,
        status,
        mitigatedPercent,
        confirmed: 'CONFIRMED',
        invalidationCondition: `Invalidated if ${timeframe} closes above ${high.toFixed(2)}.`,
        explanation: `${timeframe} Bearish FVG ${low.toFixed(2)}–${high.toFixed(2)} (${status.toLowerCase().replace('_', ' ')}).`,
      });

      if (invertedIdx !== null) {
        let ifvgStatus: ZoneLifecycleState = 'ACTIVE';
        for (let m = invertedIdx + 1; m < closedCandles.length; m++) {
          const b = closedCandles[m];
          if (b.close < low) {
            ifvgStatus = 'INVALIDATED';
            break;
          }
          if (b.low <= high && b.close >= low) {
            ifvgStatus = 'MITIGATED';
          }
        }
        if (ifvgStatus !== 'INVALIDATED') {
          inverseFvgs.push({
            id: `ifvg-${timeframe}-bull-${c1.epoch}`,
            timeframe,
            originalDirection: 'BEARISH',
            direction: 'BULLISH',
            low,
            high,
            midpoint: (low + high) / 2,
            createdEpoch: c1.epoch,
            invertedEpoch: closedCandles[invertedIdx].epoch,
            status: ifvgStatus,
            confirmed: 'CONFIRMED',
            invalidationCondition: `Invalidated if ${timeframe} candle closes back below ${low.toFixed(2)}.`,
            explanation: `${timeframe} Bullish IFVG ${low.toFixed(2)}–${high.toFixed(2)} (prior bearish FVG reclaimed up).`,
          });
        }
      }
    }
  }

  return { fvgs, inverseFvgs };
}

/**
 * Detects Order Blocks (last opposing candle before displacement/MSS), Breaker Blocks
 * (violated Order Blocks flipping polarity), and Mitigation Blocks (failed swings without sweep).
 */
function detectBlocks(params: {
  timeframe: ChartInterval;
  closedCandles: OhlcCandle[];
  displacements: IctDisplacement[];
  structureShifts: IctStructureShift[];
  sweeps: IctLiquiditySweep[];
}): {
  orderBlocks: IctOrderBlock[];
  breakerBlocks: IctOrderBlock[];
  mitigationBlocks: IctOrderBlock[];
} {
  const { timeframe, closedCandles, displacements, structureShifts, sweeps } = params;
  const orderBlocks: IctOrderBlock[] = [];
  const breakerBlocks: IctOrderBlock[] = [];
  const mitigationBlocks: IctOrderBlock[] = [];

  if (closedCandles.length < 10) {
    return { orderBlocks, breakerBlocks, mitigationBlocks };
  }

  const seenEpochs = new Set<number>();

  for (const disp of displacements.slice(-12)) {
    // Walk back up to 5 bars for last opposing candle before expansion
    let obBarIdx = -1;
    for (let j = disp.barIndex - 1; j >= Math.max(0, disp.barIndex - 5); j--) {
      const b = closedCandles[j];
      if (disp.direction === 'BULLISH' && b.close < b.open) {
        obBarIdx = j;
        break;
      }
      if (disp.direction === 'BEARISH' && b.close > b.open) {
        obBarIdx = j;
        break;
      }
    }
    if (obBarIdx < 0) continue;

    const obBar = closedCandles[obBarIdx];
    if (seenEpochs.has(obBar.epoch)) continue;
    seenEpochs.add(obBar.epoch);

    const low = Math.min(obBar.open, obBar.close, obBar.low);
    const high = Math.max(obBar.open, obBar.close, obBar.high);
    const midpoint = (low + high) / 2;

    let status: ZoneLifecycleState = 'ACTIVE';
    let violatedAt = -1;

    for (let k = disp.barIndex + 1; k < closedCandles.length; k++) {
      const fwd = closedCandles[k];
      if (disp.direction === 'BULLISH') {
        if (fwd.close < low) {
          status = 'INVALIDATED';
          violatedAt = k;
          break;
        }
        if (fwd.low <= high && fwd.low > low) {
          status = 'PARTIALLY_MITIGATED';
        }
      } else {
        if (fwd.close > high) {
          status = 'INVALIDATED';
          violatedAt = k;
          break;
        }
        if (fwd.high >= low && fwd.high < high) {
          status = 'PARTIALLY_MITIGATED';
        }
      }
    }

    const hadSweepNearOb = sweeps.some(
      (sw) => sw.direction === disp.direction && Math.abs(sw.barIndex - obBarIdx) <= 4,
    );

    if (status === 'INVALIDATED' && violatedAt > 0) {
      // Flips into Breaker Block (if swept before origin) or Mitigation Block (if no sweep)
      const flippedDir: 'BULLISH' | 'BEARISH' =
        disp.direction === 'BULLISH' ? 'BEARISH' : 'BULLISH';
      let flippedStatus: ZoneLifecycleState = 'ACTIVE';
      for (let m = violatedAt + 1; m < closedCandles.length; m++) {
        const b = closedCandles[m];
        if (flippedDir === 'BEARISH' && b.close > high) {
          flippedStatus = 'INVALIDATED';
          break;
        }
        if (flippedDir === 'BULLISH' && b.close < low) {
          flippedStatus = 'INVALIDATED';
          break;
        }
        if (flippedDir === 'BEARISH' && b.high >= low && b.close <= high) {
          flippedStatus = 'MITIGATED';
        }
        if (flippedDir === 'BULLISH' && b.low <= high && b.close >= low) {
          flippedStatus = 'MITIGATED';
        }
      }

      if (flippedStatus !== 'INVALIDATED') {
        const kind = hadSweepNearOb ? 'BREAKER_BLOCK' : 'MITIGATION_BLOCK';
        const targetArr = hadSweepNearOb ? breakerBlocks : mitigationBlocks;
        targetArr.push({
          id: `${kind.toLowerCase()}-${timeframe}-${obBar.epoch}`,
          timeframe,
          kind,
          direction: flippedDir,
          low,
          high,
          midpoint,
          createdEpoch: obBar.epoch,
          createdBarIndex: obBarIdx,
          confirmed: 'CONFIRMED',
          status: flippedStatus,
          invalidationCondition:
            flippedDir === 'BULLISH'
              ? `Invalidated if ${timeframe} closes below ${low.toFixed(2)}.`
              : `Invalidated if ${timeframe} closes above ${high.toFixed(2)}.`,
          explanation: `${timeframe} ${flippedDir} ${kind === 'BREAKER_BLOCK' ? 'Breaker' : 'Mitigation'} Block ${low.toFixed(2)}–${high.toFixed(2)} (${flippedStatus.toLowerCase()}).`,
        });
      }
    } else {
      orderBlocks.push({
        id: `ob-${timeframe}-${disp.direction.toLowerCase()}-${obBar.epoch}`,
        timeframe,
        kind: 'ORDER_BLOCK',
        direction: disp.direction,
        low,
        high,
        midpoint,
        createdEpoch: obBar.epoch,
        createdBarIndex: obBarIdx,
        confirmed: 'CONFIRMED',
        status,
        invalidationCondition:
          disp.direction === 'BULLISH'
            ? `Invalidated if ${timeframe} closes below ${low.toFixed(2)}.`
            : `Invalidated if ${timeframe} closes above ${high.toFixed(2)}.`,
        explanation: `${timeframe} ${disp.direction} Order Block ${low.toFixed(2)}–${high.toFixed(2)} (${status.toLowerCase().replace('_', ' ')}).`,
      });
    }
  }

  // Also check structure shifts that left clean un-swept failure swings as Mitigation Blocks
  for (const sh of structureShifts.slice(-6)) {
    if (sh.kind === 'CHOCH' && !mitigationBlocks.some((mb) => Math.abs(mb.createdBarIndex - sh.barIndex) <= 3)) {
      const refBar = closedCandles[Math.max(0, sh.barIndex - 2)];
      if (!refBar) continue;
      const low = Math.min(refBar.open, refBar.close);
      const high = Math.max(refBar.open, refBar.close);
      if (high <= low) continue;
      mitigationBlocks.push({
        id: `mb-shift-${timeframe}-${refBar.epoch}`,
        timeframe,
        kind: 'MITIGATION_BLOCK',
        direction: sh.direction,
        low,
        high,
        midpoint: (low + high) / 2,
        createdEpoch: refBar.epoch,
        createdBarIndex: Math.max(0, sh.barIndex - 2),
        confirmed: 'CONFIRMED',
        status: 'ACTIVE',
        invalidationCondition:
          sh.direction === 'BULLISH'
            ? `Invalidated if ${timeframe} closes below ${low.toFixed(2)}.`
            : `Invalidated if ${timeframe} closes above ${high.toFixed(2)}.`,
        explanation: `${timeframe} ${sh.direction} Mitigation Block ${low.toFixed(2)}–${high.toFixed(2)} near ${sh.kind}.`,
      });
    }
  }

  return { orderBlocks, breakerBlocks, mitigationBlocks };
}

/**
 * Detects ICT Change in State of Delivery (CISD) strictly on closed candles:
 * - Bullish CISD: closes cleanly above the opening price of the most recent down-close delivery leg.
 * - Bearish CISD: closes cleanly below the opening price of the most recent up-close delivery leg.
 */
function detectCisdEvents(
  timeframe: ChartInterval,
  closedCandles: OhlcCandle[],
  atr: number,
): IctCisd[] {
  const cisds: IctCisd[] = [];
  if (closedCandles.length < 10) return cisds;

  const scanStart = Math.max(4, closedCandles.length - 36);
  const seenKey = new Set<string>();

  for (let i = scanStart; i < closedCandles.length; i++) {
    const bar = closedCandles[i];
    const prev = closedCandles[i - 1];

    // Check Bullish CISD: walk back up to 5 bars for a down-close delivery series
    if (bar.close > bar.open) {
      let startOfDownSeries = -1;
      for (let k = i - 1; k >= Math.max(0, i - 5); k--) {
        if (closedCandles[k].close < closedCandles[k].open) {
          startOfDownSeries = k;
        } else if (startOfDownSeries !== -1) {
          break;
        } else {
          break;
        }
      }
      if (startOfDownSeries !== -1) {
        const deliveryOpen = closedCandles[startOfDownSeries].open;
        if (
          bar.close > deliveryOpen &&
          prev.close <= deliveryOpen &&
          bar.close - bar.open >= Math.max(0.02, atr * 0.35)
        ) {
          const key = `bull-${startOfDownSeries}-${deliveryOpen.toFixed(2)}`;
          if (!seenKey.has(key)) {
            seenKey.add(key);
            let status: ZoneLifecycleState = 'ACTIVE';
            const seriesLow = Math.min(
              ...closedCandles.slice(startOfDownSeries, i + 1).map((c) => c.low),
            );
            for (let m = i + 1; m < closedCandles.length; m++) {
              if (closedCandles[m].close < seriesLow) {
                status = 'INVALIDATED';
                break;
              }
              if (closedCandles[m].low <= deliveryOpen) {
                status = 'MITIGATED';
              }
            }
            cisds.push({
              id: `cisd-${timeframe}-bull-${bar.epoch}`,
              timeframe,
              direction: 'BULLISH',
              deliveryOpenLevel: deliveryOpen,
              epoch: bar.epoch,
              barIndex: i,
              closePrice: bar.close,
              confirmed: 'CONFIRMED',
              status,
              invalidationCondition: `Invalidated if ${timeframe} closes below delivery origin low ${seriesLow.toFixed(2)}.`,
              explanation: `${timeframe} Bullish CISD closed above down-close delivery open ${deliveryOpen.toFixed(2)} (close ${bar.close.toFixed(2)}).`,
            });
          }
        }
      }
    }

    // Check Bearish CISD: walk back up to 5 bars for an up-close delivery series
    if (bar.close < bar.open) {
      let startOfUpSeries = -1;
      for (let k = i - 1; k >= Math.max(0, i - 5); k--) {
        if (closedCandles[k].close > closedCandles[k].open) {
          startOfUpSeries = k;
        } else if (startOfUpSeries !== -1) {
          break;
        } else {
          break;
        }
      }
      if (startOfUpSeries !== -1) {
        const deliveryOpen = closedCandles[startOfUpSeries].open;
        if (
          bar.close < deliveryOpen &&
          prev.close >= deliveryOpen &&
          bar.open - bar.close >= Math.max(0.02, atr * 0.35)
        ) {
          const key = `bear-${startOfUpSeries}-${deliveryOpen.toFixed(2)}`;
          if (!seenKey.has(key)) {
            seenKey.add(key);
            let status: ZoneLifecycleState = 'ACTIVE';
            const seriesHigh = Math.max(
              ...closedCandles.slice(startOfUpSeries, i + 1).map((c) => c.high),
            );
            for (let m = i + 1; m < closedCandles.length; m++) {
              if (closedCandles[m].close > seriesHigh) {
                status = 'INVALIDATED';
                break;
              }
              if (closedCandles[m].high >= deliveryOpen) {
                status = 'MITIGATED';
              }
            }
            cisds.push({
              id: `cisd-${timeframe}-bear-${bar.epoch}`,
              timeframe,
              direction: 'BEARISH',
              deliveryOpenLevel: deliveryOpen,
              epoch: bar.epoch,
              barIndex: i,
              closePrice: bar.close,
              confirmed: 'CONFIRMED',
              status,
              invalidationCondition: `Invalidated if ${timeframe} closes above delivery origin high ${seriesHigh.toFixed(2)}.`,
              explanation: `${timeframe} Bearish CISD closed below up-close delivery open ${deliveryOpen.toFixed(2)} (close ${bar.close.toFixed(2)}).`,
            });
          }
        }
      }
    }
  }

  return cisds;
}

/**
 * Detects overlapping FVG + Order Block / Breaker / Mitigation Block confluences.
 */
function detectFvgObConfluences(params: {
  timeframe: ChartInterval;
  fvgs: IctFairValueGap[];
  blocks: IctOrderBlock[];
  atr: number;
}): FvgObConfluence[] {
  const { timeframe, fvgs, blocks, atr } = params;
  const confluences: FvgObConfluence[] = [];
  const nearTolerance = Math.max(0.02, atr * 0.15);

  for (const fvg of fvgs) {
    if (fvg.status === 'FILLED') continue;
    for (const blk of blocks) {
      if (blk.status === 'INVALIDATED' || blk.direction !== fvg.direction) continue;
      const overlapLow = Math.max(fvg.low, blk.low);
      const overlapHigh = Math.min(fvg.high, blk.high);
      const touches = overlapHigh >= overlapLow - nearTolerance;
      if (!touches) continue;

      const low = overlapHigh > overlapLow ? overlapLow : Math.min(fvg.low, blk.low);
      const high = overlapHigh > overlapLow ? overlapHigh : Math.max(fvg.high, blk.high);
      confluences.push({
        id: `conf-${timeframe}-${fvg.id}-${blk.id}`,
        timeframe,
        direction: fvg.direction,
        low,
        high,
        midpoint: (low + high) / 2,
        fvgId: fvg.id,
        blockId: blk.id,
        blockKind: blk.kind,
        createdEpoch: Math.max(fvg.createdEpoch, blk.createdEpoch),
        confirmed: 'CONFIRMED',
        status: blk.status,
        explanation: `${timeframe} ${fvg.direction} FVG + ${blk.kind.replace('_', ' ')} confluence (${low.toFixed(2)}–${high.toFixed(2)}).`,
      });
    }
  }

  return confluences.sort((a, b) => b.createdEpoch - a.createdEpoch);
}

export function analyzeTimeframePatterns(params: {
  timeframe: ChartInterval;
  candles: OhlcCandle[];
  livePrice: number | null;
  config: IctConfig;
  hasFormingTail?: boolean;
}): TimeframePatternSnapshot {
  const { timeframe, candles, livePrice, config, hasFormingTail = true } = params;
  const closed = getClosedSlice(candles, hasFormingTail);

  if (closed.length < 12) {
    return {
      timeframe,
      totalCandles: candles.length,
      closedCount: closed.length,
      bias: 'NEUTRAL',
      trendStructure: `Collecting closed ${timeframe} bars (${closed.length}/12)`,
      atr14: 0,
      dealingRange: null,
      swings: [],
      equalLevels: [],
      bslLevels: [],
      sslLevels: [],
      sweeps: [],
      structureShifts: [],
      cisds: [],
      displacements: [],
      fvgs: [],
      inverseFvgs: [],
      orderBlocks: [],
      breakerBlocks: [],
      mitigationBlocks: [],
      fvgObConfluences: [],
      fibOte: null,
      chartMarkers: [],
    };
  }

  const lastClosed = closed[closed.length - 1];
  const refPrice = livePrice ?? lastClosed.close;

  const atrSeries = calculateATR(closed, 14);
  const atr =
    atrSeries.slice().reverse().find((v): v is number => v !== null) ??
    Math.max(0.25, lastClosed.high - lastClosed.low);

  const left = timeframe === '1m' ? 3 : 2;
  const right = 2;
  const swings = detectSwingsForTimeframe(timeframe, closed, left, right);
  const highs = swings.filter((s) => s.type === 'HIGH');
  const lows = swings.filter((s) => s.type === 'LOW');

  const h1 = highs[highs.length - 1];
  const h0 = highs[highs.length - 2];
  const l1 = lows[lows.length - 1];
  const l0 = lows[lows.length - 2];

  let bias: HtfBias = 'NEUTRAL';
  let trendStructure = 'Range / Consolidating';

  if (h1 && h0 && l1 && l0) {
    const isHH = h1.price > h0.price;
    const isHL = l1.price > l0.price;
    const isLH = h1.price < h0.price;
    const isLL = l1.price < l0.price;

    if ((isHH && isHL) || (lastClosed.close > h1.price && isHL)) {
      bias = 'BULLISH';
      trendStructure = lastClosed.close > h1.price ? 'Bullish BOS (HH/HL)' : 'Bullish (HH/HL)';
    } else if ((isLH && isLL) || (lastClosed.close < l1.price && isLH)) {
      bias = 'BEARISH';
      trendStructure = lastClosed.close < l1.price ? 'Bearish BOS (LH/LL)' : 'Bearish (LH/LL)';
    } else if (lastClosed.close > h1.price) {
      bias = 'BULLISH';
      trendStructure = `Closed > swing high ${h1.price.toFixed(2)}`;
    } else if (lastClosed.close < l1.price) {
      bias = 'BEARISH';
      trendStructure = `Closed < swing low ${l1.price.toFixed(2)}`;
    } else {
      bias = 'NEUTRAL';
      trendStructure = `Range ${l1.price.toFixed(2)}–${h1.price.toFixed(2)}`;
    }
  } else {
    const lb = closed.slice(-8);
    const delta = lastClosed.close - lb[0].open;
    if (delta > atr * 0.8) {
      bias = 'BULLISH';
      trendStructure = 'Bullish sequence';
    } else if (delta < -atr * 0.8) {
      bias = 'BEARISH';
      trendStructure = 'Bearish sequence';
    }
  }

  const eqTolerance = Math.max(0.05, atr * config.equalLevelToleranceAtr);
  const equalLevels = detectEqualLevelsForTimeframe(timeframe, swings, closed, eqTolerance);

  const bslLevels = highs
    .filter((s) => !s.swept && s.price > refPrice)
    .map((s) => s.price)
    .sort((a, b) => a - b)
    .slice(0, 4);

  const sslLevels = lows
    .filter((s) => !s.swept && s.price < refPrice)
    .map((s) => s.price)
    .sort((a, b) => b - a)
    .slice(0, 4);

  // Sweeps on closed bars
  const sweeps: IctLiquiditySweep[] = [];
  const minSweepExceed = Math.max(0.02, atr * config.sweepMinExceedAtr);
  const scanStart = Math.max(8, closed.length - 36);

  for (let i = scanStart; i < closed.length; i++) {
    const bar = closed[i];
    const priorLows = lows.filter((s) => s.confirmedAtIndex < i && s.index >= i - 80);
    const priorHighs = highs.filter((s) => s.confirmedAtIndex < i && s.index >= i - 80);

    const ssl = priorLows
      .filter((s) => bar.low < s.price - minSweepExceed && bar.close > s.price)
      .sort((a, b) => b.index - a.index)[0];
    if (ssl) {
      sweeps.push({
        id: `swp-${timeframe}-ssl-${bar.epoch}`,
        timeframe,
        direction: 'BULLISH',
        sweepType: 'SSL_SWEEP',
        levelSwept: ssl.price,
        extremePrice: bar.low,
        closePrice: bar.close,
        epoch: bar.epoch,
        barIndex: i,
        confirmed: 'CONFIRMED',
        invalidationCondition: `Invalidated if ${timeframe} closes below sweep low ${bar.low.toFixed(2)}.`,
        sourceLabel: `${timeframe} SSL Sweep`,
        explanation: `${timeframe} swept SSL ${ssl.price.toFixed(2)} (low ${bar.low.toFixed(2)}), closed ${bar.close.toFixed(2)}.`,
      });
    }

    const bsl = priorHighs
      .filter((s) => bar.high > s.price + minSweepExceed && bar.close < s.price)
      .sort((a, b) => b.index - a.index)[0];
    if (bsl) {
      sweeps.push({
        id: `swp-${timeframe}-bsl-${bar.epoch}`,
        timeframe,
        direction: 'BEARISH',
        sweepType: 'BSL_SWEEP',
        levelSwept: bsl.price,
        extremePrice: bar.high,
        closePrice: bar.close,
        epoch: bar.epoch,
        barIndex: i,
        confirmed: 'CONFIRMED',
        invalidationCondition: `Invalidated if ${timeframe} closes above sweep high ${bar.high.toFixed(2)}.`,
        sourceLabel: `${timeframe} BSL Sweep`,
        explanation: `${timeframe} swept BSL ${bsl.price.toFixed(2)} (high ${bar.high.toFixed(2)}), closed ${bar.close.toFixed(2)}.`,
      });
    }
  }

  // Displacements
  const displacements: IctDisplacement[] = [];
  for (let i = scanStart; i < closed.length; i++) {
    const bar = closed[i];
    const body = Math.abs(bar.close - bar.open);
    const range = Math.max(0.0001, bar.high - bar.low);
    const prior10 = closed.slice(Math.max(0, i - 10), i);
    const avgBody =
      prior10.length > 0
        ? prior10.reduce((sum, b) => sum + Math.abs(b.close - b.open), 0) / prior10.length
        : body;
    const atrMult = atr > 0 ? body / atr : 0;

    if (atrMult >= config.displacementAtrMultiplier && body >= avgBody * 1.35) {
      if (bar.close > bar.open && bar.close >= bar.low + range * 0.62) {
        displacements.push({
          id: `disp-${timeframe}-bull-${bar.epoch}`,
          timeframe,
          direction: 'BULLISH',
          epoch: bar.epoch,
          barIndex: i,
          open: bar.open,
          close: bar.close,
          high: bar.high,
          low: bar.low,
          bodySize: body,
          atrMultiple: atrMult,
          confirmed: 'CONFIRMED',
          explanation: `${timeframe} Bullish displacement ${body.toFixed(2)} pts (${atrMult.toFixed(2)}x ATR).`,
        });
      } else if (bar.close < bar.open && bar.close <= bar.high - range * 0.62) {
        displacements.push({
          id: `disp-${timeframe}-bear-${bar.epoch}`,
          timeframe,
          direction: 'BEARISH',
          epoch: bar.epoch,
          barIndex: i,
          open: bar.open,
          close: bar.close,
          high: bar.high,
          low: bar.low,
          bodySize: body,
          atrMultiple: atrMult,
          confirmed: 'CONFIRMED',
          explanation: `${timeframe} Bearish displacement ${body.toFixed(2)} pts (${atrMult.toFixed(2)}x ATR).`,
        });
      }
    }
  }

  // Structure Shifts (BOS / MSS / CHOCH)
  const structureShifts: IctStructureShift[] = [];
  for (let i = scanStart; i < closed.length; i++) {
    const bar = closed[i];
    const priorHigh = highs.filter((s) => s.confirmedAtIndex < i).slice(-1)[0];
    const priorLow = lows.filter((s) => s.confirmedAtIndex < i).slice(-1)[0];

    if (priorHigh && bar.close > priorHigh.price && closed[i - 1].close <= priorHigh.price) {
      const hasSweep = sweeps.some(
        (sw) => sw.direction === 'BULLISH' && sw.barIndex <= i && i - sw.barIndex <= 10,
      );
      const kind: IctStructureShift['kind'] = hasSweep
        ? 'MSS'
        : priorHigh.label === 'LH'
          ? 'CHOCH'
          : 'BOS';
      structureShifts.push({
        id: `shift-${timeframe}-bull-${bar.epoch}`,
        timeframe,
        kind,
        direction: 'BULLISH',
        brokenLevel: priorHigh.price,
        epoch: bar.epoch,
        barIndex: i,
        closePrice: bar.close,
        confirmed: 'CONFIRMED',
        invalidationCondition: `Invalidated if ${timeframe} closes back below ${priorLow?.price.toFixed(2) ?? bar.low.toFixed(2)}.`,
        explanation: `${timeframe} Bullish ${kind} above ${priorHigh.price.toFixed(2)} (close ${bar.close.toFixed(2)}).`,
      });
    }

    if (priorLow && bar.close < priorLow.price && closed[i - 1].close >= priorLow.price) {
      const hasSweep = sweeps.some(
        (sw) => sw.direction === 'BEARISH' && sw.barIndex <= i && i - sw.barIndex <= 10,
      );
      const kind: IctStructureShift['kind'] = hasSweep
        ? 'MSS'
        : priorLow.label === 'HL'
          ? 'CHOCH'
          : 'BOS';
      structureShifts.push({
        id: `shift-${timeframe}-bear-${bar.epoch}`,
        timeframe,
        kind,
        direction: 'BEARISH',
        brokenLevel: priorLow.price,
        epoch: bar.epoch,
        barIndex: i,
        closePrice: bar.close,
        confirmed: 'CONFIRMED',
        invalidationCondition: `Invalidated if ${timeframe} closes back above ${priorHigh?.price.toFixed(2) ?? bar.high.toFixed(2)}.`,
        explanation: `${timeframe} Bearish ${kind} below ${priorLow.price.toFixed(2)} (close ${bar.close.toFixed(2)}).`,
      });
    }
  }

  const { fvgs, inverseFvgs } = detectFvgsAndInverseFvgs(timeframe, closed, atr);
  const { orderBlocks, breakerBlocks, mitigationBlocks } = detectBlocks({
    timeframe,
    closedCandles: closed,
    displacements,
    structureShifts,
    sweeps,
  });
  const cisds = detectCisdEvents(timeframe, closed, atr);
  const fvgObConfluences = detectFvgObConfluences({
    timeframe,
    fvgs,
    blocks: [...orderBlocks, ...breakerBlocks, ...mitigationBlocks],
    atr,
  });

  // Dealing Range
  let dealingRange: IctDealingRange | null = null;
  const recentSwings = swings.slice(-12);
  const rangeHigh = recentSwings.filter((s) => s.type === 'HIGH').sort((a, b) => b.price - a.price)[0];
  const rangeLow = recentSwings.filter((s) => s.type === 'LOW').sort((a, b) => a.price - b.price)[0];

  if (rangeHigh && rangeLow && rangeHigh.price > rangeLow.price) {
    const high = rangeHigh.price;
    const low = rangeLow.price;
    const span = high - low;
    const eq = low + span * 0.5;
    const pct = Math.max(0, Math.min(100, ((refPrice - low) / span) * 100));
    const currentZone: IctDealingRange['currentZone'] =
      Math.abs(pct - 50) <= 3 ? 'EQUILIBRIUM' : refPrice < eq ? 'DISCOUNT' : 'PREMIUM';
    dealingRange = {
      high,
      low,
      equilibrium: eq,
      premiumStart: eq,
      discountEnd: eq,
      oteLow: low + span * 0.21, // 79% retracement from high
      oteHigh: low + span * 0.38, // 62% retracement from high
      currentZone,
      currentPercent: pct,
      explanation: `${timeframe} Range ${low.toFixed(2)}–${high.toFixed(2)} · 50% EQ ${eq.toFixed(2)} · ${currentZone} (${pct.toFixed(1)}%).`,
    };
  }

  const fibOte = detectConfirmedFibonacciOte({
    timeframe,
    closedCandles: closed,
    swings,
    displacements,
    structureShifts,
    atr,
    currentPrice: refPrice,
  });

  // Chart markers for this timeframe
  const chartMarkers: IctChartMarker[] = [];
  for (const s of swings.slice(-10)) {
    chartMarkers.push({
      id: `mk-${timeframe}-sw-${s.epoch}-${s.type}`,
      epoch: s.epoch,
      price: s.price,
      position: s.type === 'HIGH' ? 'aboveBar' : 'belowBar',
      shape: 'circle',
      color: s.type === 'HIGH' ? '#FB7185' : '#34D399',
      text: s.label === 'SWING' ? (s.type === 'HIGH' ? 'SH' : 'SL') : s.label,
      category: 'SWING',
      explanation: `${timeframe} ${s.label} at ${s.price.toFixed(2)}`,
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
  for (const sh of structureShifts.slice(-6)) {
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
  for (const ob of orderBlocks.filter((o) => o.status !== 'INVALIDATED').slice(-3)) {
    chartMarkers.push({
      id: `mk-${ob.id}`,
      epoch: ob.createdEpoch,
      price: ob.midpoint,
      position: ob.direction === 'BULLISH' ? 'belowBar' : 'aboveBar',
      shape: 'square',
      color: ob.direction === 'BULLISH' ? '#22D3EE' : '#F472B6',
      text: 'OB',
      category: 'OB',
      explanation: ob.explanation,
    });
  }
  for (const cisd of cisds.filter((c) => c.status !== 'INVALIDATED').slice(-3)) {
    chartMarkers.push({
      id: `mk-${cisd.id}`,
      epoch: cisd.epoch,
      price: cisd.closePrice,
      position: cisd.direction === 'BULLISH' ? 'belowBar' : 'aboveBar',
      shape: cisd.direction === 'BULLISH' ? 'arrowUp' : 'arrowDown',
      color: cisd.direction === 'BULLISH' ? '#34D399' : '#FB7185',
      text: 'CISD',
      category: 'CISD',
      explanation: cisd.explanation,
    });
  }
  chartMarkers.sort((a, b) => a.epoch - b.epoch);

  return {
    timeframe,
    totalCandles: candles.length,
    closedCount: closed.length,
    bias,
    trendStructure,
    atr14: atr,
    dealingRange,
    swings,
    equalLevels,
    bslLevels,
    sslLevels,
    sweeps,
    structureShifts,
    cisds,
    displacements,
    fvgs,
    inverseFvgs,
    orderBlocks,
    breakerBlocks,
    mitigationBlocks,
    fvgObConfluences,
    fibOte,
    chartMarkers,
  };
}
