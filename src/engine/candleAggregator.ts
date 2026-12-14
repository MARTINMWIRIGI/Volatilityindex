import type { ChartInterval, OhlcCandle } from '../types/trading';

export const INTERVAL_SECONDS: Record<ChartInterval, number> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '30m': 1800,
  '1h': 3600,
  '4h': 14400,
  '1d': 86400,
  '1w': 604800,
};

export const ALL_CHART_INTERVALS: ChartInterval[] = [
  '1m',
  '5m',
  '15m',
  '30m',
  '1h',
  '4h',
  '1d',
  '1w',
];

// 1970-01-01 was Thursday; Monday 1970-01-05 00:00:00 UTC is 4 * 86400 = 345600
const MONDAY_UTC_OFFSET_SEC = 4 * 86400;

/**
 * Returns the exact UTC candle start epoch (seconds) for any timeframe.
 * Weekly candles align cleanly to Monday 00:00:00 UTC.
 */
export function getIntervalBucketEpoch(epochSec: number, interval: ChartInterval): number {
  if (interval === '1w') {
    const shifted = epochSec - MONDAY_UTC_OFFSET_SEC;
    return Math.floor(shifted / 604800) * 604800 + MONDAY_UTC_OFFSET_SEC;
  }
  const step = INTERVAL_SECONDS[interval];
  return Math.floor(epochSec / step) * step;
}

/**
 * Normalizes raw daily candles to UTC 00:00:00 buckets and merges any duplicate/partial boundaries.
 */
export function normalizeDailyCandles(rawDaily: OhlcCandle[]): OhlcCandle[] {
  return aggregateCandles(rawDaily, '1d');
}

/**
 * Aggregates lower-timeframe OHLC candles into higher-timeframe candles using exact UTC boundaries.
 */
export function aggregateCandles(
  sourceCandles: OhlcCandle[],
  targetInterval: ChartInterval,
): OhlcCandle[] {
  if (sourceCandles.length === 0) return [];

  const sorted = sourceCandles
    .filter(
      (c) =>
        Number.isFinite(c.epoch) &&
        Number.isFinite(c.open) &&
        Number.isFinite(c.high) &&
        Number.isFinite(c.low) &&
        Number.isFinite(c.close),
    )
    .slice()
    .sort((a, b) => a.epoch - b.epoch);

  const buckets = new Map<number, OhlcCandle>();

  for (const c of sorted) {
    const bucket = getIntervalBucketEpoch(c.epoch, targetInterval);
    const existing = buckets.get(bucket);
    if (!existing) {
      buckets.set(bucket, {
        epoch: bucket,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      });
    } else {
      existing.high = Math.max(existing.high, c.high);
      existing.low = Math.min(existing.low, c.low);
      existing.close = c.close;
    }
  }

  return Array.from(buckets.values()).sort((a, b) => a.epoch - b.epoch);
}

/**
 * Merges an incoming live tick into a timeframe's OHLC array without duplicating ticks.
 */
export function mergeTickIntoIntervalCandles(
  candles: OhlcCandle[],
  tickEpoch: number,
  quote: number,
  interval: ChartInterval,
  maxCandles = 500,
): OhlcCandle[] {
  if (candles.length === 0) return candles;
  const bucketEpoch = getIntervalBucketEpoch(tickEpoch, interval);
  const last = candles[candles.length - 1];

  if (bucketEpoch < last.epoch) {
    return candles;
  }

  if (bucketEpoch === last.epoch) {
    const updated: OhlcCandle = {
      epoch: last.epoch,
      open: last.open,
      high: Math.max(last.high, quote),
      low: Math.min(last.low, quote),
      close: quote,
    };
    const next = candles.slice();
    next[next.length - 1] = updated;
    return next;
  }

  const newCandle: OhlcCandle = {
    epoch: bucketEpoch,
    open: quote,
    high: quote,
    low: quote,
    close: quote,
  };
  const next = [...candles, newCandle];
  if (next.length > maxCandles) {
    return next.slice(next.length - maxCandles);
  }
  return next;
}
