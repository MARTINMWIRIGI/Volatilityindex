import type {
  FibonacciLevel,
  FibonacciOteSetup,
  IctDisplacement,
  IctStructureShift,
  IctSwing,
} from '../types/ict';
import type { ChartInterval, OhlcCandle } from '../types/trading';

const FIB_RATIOS: { ratio: 0 | 0.5 | 0.62 | 0.705 | 0.79 | 1; label: FibonacciLevel['label'] }[] = [
  { ratio: 0, label: '0%' },
  { ratio: 0.5, label: '50%' },
  { ratio: 0.62, label: '62%' },
  { ratio: 0.705, label: '70.5%' },
  { ratio: 0.79, label: '79%' },
  { ratio: 1, label: '100%' },
];

/**
 * Computes exact ICT Fibonacci retracement levels from an anchor swing leg:
 * - BULLISH leg: swingStartPrice (Low, 100%) -> swingEndPrice (High, 0%).
 *   Retracement into 62%–79% pulls price down into discount toward swing low.
 * - BEARISH leg: swingStartPrice (High, 100%) -> swingEndPrice (Low, 0%).
 *   Retracement into 62%–79% pulls price up into premium toward swing high.
 */
export function buildFibonacciOteSetup(params: {
  timeframe: ChartInterval;
  direction: 'BULLISH' | 'BEARISH';
  swingStartEpoch: number;
  swingEndEpoch: number;
  swingStartPrice: number;
  swingEndPrice: number;
  impulseAtrMultiple: number;
  currentPrice: number | null;
  frozen?: boolean;
  frozenReason?: string;
}): FibonacciOteSetup | null {
  const {
    timeframe,
    direction,
    swingStartEpoch,
    swingEndEpoch,
    swingStartPrice,
    swingEndPrice,
    impulseAtrMultiple,
    currentPrice,
    frozen = false,
    frozenReason = '',
  } = params;

  const span =
    direction === 'BULLISH'
      ? swingEndPrice - swingStartPrice
      : swingStartPrice - swingEndPrice;

  if (!Number.isFinite(span) || span <= 0) return null;

  // For BULLISH: price at ratio r = swingEndPrice - span * r
  // For BEARISH: price at ratio r = swingEndPrice + span * r
  const priceAtRatio = (r: number) =>
    direction === 'BULLISH' ? swingEndPrice - span * r : swingEndPrice + span * r;

  const levels: FibonacciLevel[] = FIB_RATIOS.map((item) => ({
    ratio: item.ratio,
    label: item.label,
    price: Number(priceAtRatio(item.ratio).toFixed(4)),
  }));

  const p62 = priceAtRatio(0.62);
  const p705 = priceAtRatio(0.705);
  const p79 = priceAtRatio(0.79);
  const p50 = priceAtRatio(0.5);

  const oteLow = Math.min(p62, p79);
  const oteHigh = Math.max(p62, p79);

  const priceInOte =
    currentPrice !== null && currentPrice >= oteLow && currentPrice <= oteHigh;

  const priceInDiscountOrPremium =
    currentPrice !== null &&
    (direction === 'BULLISH' ? currentPrice <= p50 : currentPrice >= p50);

  const dirLabel = direction === 'BULLISH' ? 'Bullish' : 'Bearish';
  const anchorText =
    direction === 'BULLISH'
      ? `${swingStartPrice.toFixed(2)} low -> ${swingEndPrice.toFixed(2)} high`
      : `${swingStartPrice.toFixed(2)} high -> ${swingEndPrice.toFixed(2)} low`;

  return {
    id: `ote-${timeframe}-${direction}-${swingStartEpoch}-${swingEndEpoch}`,
    timeframe,
    direction,
    swingStartEpoch,
    swingEndEpoch,
    swingStartPrice,
    swingEndPrice,
    impulseAtrMultiple,
    oteLow,
    oteHigh,
    oteMidpoint705: p705,
    equilibrium50: p50,
    levels,
    priceInOte,
    priceInDiscountOrPremium,
    frozen,
    frozenReason,
    explanation: `${timeframe} ${dirLabel} impulse (${anchorText}) · OTE 62%–79%: ${oteLow.toFixed(2)}–${oteHigh.toFixed(2)} (70.5% @ ${p705.toFixed(2)}).`,
  };
}

/**
 * Selects the strongest confirmed displacement / impulse swing leg on closed candles
 * to anchor Fibonacci OTE retracements without repainting inside the current forming candle.
 */
export function detectConfirmedFibonacciOte(params: {
  timeframe: ChartInterval;
  closedCandles: OhlcCandle[];
  swings: IctSwing[];
  displacements: IctDisplacement[];
  structureShifts: IctStructureShift[];
  atr: number;
  currentPrice: number | null;
}): FibonacciOteSetup | null {
  const { timeframe, closedCandles, swings, displacements, structureShifts, atr, currentPrice } =
    params;

  if (closedCandles.length < 15 || swings.length < 2) return null;

  const lastClosed = closedCandles[closedCandles.length - 1];
  const latestShift = structureShifts[structureShifts.length - 1] ?? null;
  const latestDisp = displacements[displacements.length - 1] ?? null;

  // Prefer direction of latest confirmed MSS/CHOCH or Displacement
  const preferredDir: 'BULLISH' | 'BEARISH' =
    latestShift && (!latestDisp || latestShift.barIndex >= latestDisp.barIndex - 3)
      ? latestShift.direction
      : latestDisp
        ? latestDisp.direction
        : lastClosed.close >= closedCandles[Math.max(0, closedCandles.length - 8)].open
          ? 'BULLISH'
          : 'BEARISH';

  const highs = swings.filter((s) => s.type === 'HIGH');
  const lows = swings.filter((s) => s.type === 'LOW');
  if (highs.length === 0 || lows.length === 0) return null;

  if (preferredDir === 'BULLISH') {
    // Anchor from most recent confirmed swing low prior to the impulse high
    const recentLow = lows.slice(-4).sort((a, b) => a.price - b.price)[0];
    const postHighs = highs.filter((h) => h.index > recentLow.index);
    const impulseHigh =
      postHighs.length > 0
        ? postHighs.sort((a, b) => b.price - a.price)[0]
        : null;

    let endPrice = impulseHigh?.price ?? null;
    let endEpoch = impulseHigh?.epoch ?? lastClosed.epoch;

    // If impulse pushed past last swing high without a confirmed swing pivot yet, use highest closed bar post-low
    const postSlice = closedCandles.slice(recentLow.index + 1);
    if (postSlice.length >= 2) {
      let maxBar = postSlice[0];
      for (const b of postSlice) {
        if (b.high > maxBar.high) maxBar = b;
      }
      if (!endPrice || maxBar.high > endPrice) {
        endPrice = maxBar.high;
        endEpoch = maxBar.epoch;
      }
    }

    if (!endPrice || endPrice <= recentLow.price) return null;
    const impulseMult = atr > 0 ? (endPrice - recentLow.price) / atr : 0;
    if (impulseMult < 1.2) return null;

    return buildFibonacciOteSetup({
      timeframe,
      direction: 'BULLISH',
      swingStartEpoch: recentLow.epoch,
      swingEndEpoch: endEpoch,
      swingStartPrice: recentLow.price,
      swingEndPrice: endPrice,
      impulseAtrMultiple: impulseMult,
      currentPrice,
    });
  }

  // BEARISH impulse leg
  const recentHigh = highs.slice(-4).sort((a, b) => b.price - a.price)[0];
  const postLows = lows.filter((l) => l.index > recentHigh.index);
  const impulseLow =
    postLows.length > 0 ? postLows.sort((a, b) => a.price - b.price)[0] : null;

  let endPrice = impulseLow?.price ?? null;
  let endEpoch = impulseLow?.epoch ?? lastClosed.epoch;

  const postSlice = closedCandles.slice(recentHigh.index + 1);
  if (postSlice.length >= 2) {
    let minBar = postSlice[0];
    for (const b of postSlice) {
      if (b.low < minBar.low) minBar = b;
    }
    if (!endPrice || minBar.low < endPrice) {
      endPrice = minBar.low;
      endEpoch = minBar.epoch;
    }
  }

  if (!endPrice || recentHigh.price <= endPrice) return null;
  const impulseMult = atr > 0 ? (recentHigh.price - endPrice) / atr : 0;
  if (impulseMult < 1.2) return null;

  return buildFibonacciOteSetup({
    timeframe,
    direction: 'BEARISH',
    swingStartEpoch: recentHigh.epoch,
    swingEndEpoch: endEpoch,
    swingStartPrice: recentHigh.price,
    swingEndPrice: endPrice,
    impulseAtrMultiple: impulseMult,
    currentPrice,
  });
}

/**
 * Re-evaluates a frozen OTE anchor against live spot without mutating its swing anchors.
 */
export function evaluateFrozenOte(
  frozenSetup: FibonacciOteSetup,
  currentPrice: number | null,
): FibonacciOteSetup {
  const rebuilt = buildFibonacciOteSetup({
    timeframe: frozenSetup.timeframe,
    direction: frozenSetup.direction,
    swingStartEpoch: frozenSetup.swingStartEpoch,
    swingEndEpoch: frozenSetup.swingEndEpoch,
    swingStartPrice: frozenSetup.swingStartPrice,
    swingEndPrice: frozenSetup.swingEndPrice,
    impulseAtrMultiple: frozenSetup.impulseAtrMultiple,
    currentPrice,
    frozen: true,
    frozenReason: frozenSetup.frozenReason || 'Signal swing anchors frozen until setup invalidation or expiry.',
  });
  return rebuilt ?? frozenSetup;
}
