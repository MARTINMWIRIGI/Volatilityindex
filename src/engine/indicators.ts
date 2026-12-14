import type { IndicatorSnapshot, OhlcCandle } from '../types/trading';

export function calculateEMA(values: number[], period: number): (number | null)[] {
  const result: (number | null)[] = new Array(values.length).fill(null);
  if (values.length < period || period <= 0) {
    return result;
  }

  let sum = 0;
  for (let i = 0; i < period; i++) {
    sum += values[i];
  }
  let ema = sum / period;
  result[period - 1] = ema;

  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    result[i] = ema;
  }

  return result;
}

export function calculateRSI(closes: number[], period = 14): (number | null)[] {
  const result: (number | null)[] = new Array(closes.length).fill(null);
  if (closes.length <= period || period <= 0) {
    return result;
  }

  let gainSum = 0;
  let lossSum = 0;

  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) {
      gainSum += diff;
    } else {
      lossSum += Math.abs(diff);
    }
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;

  const firstRs = avgLoss === 0 ? (avgGain === 0 ? 50 : 100) : 100 - 100 / (1 + avgGain / avgLoss);
  result[period] = firstRs;

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;

    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;

    if (avgLoss === 0 && avgGain === 0) {
      result[i] = 50;
    } else if (avgLoss === 0) {
      result[i] = 100;
    } else {
      const rs = avgGain / avgLoss;
      result[i] = 100 - 100 / (1 + rs);
    }
  }

  return result;
}

export function calculateMACD(
  closes: number[],
  fastPeriod = 12,
  slowPeriod = 26,
  signalPeriod = 9,
): {
  macd: (number | null)[];
  signal: (number | null)[];
  histogram: (number | null)[];
} {
  const len = closes.length;
  const macd: (number | null)[] = new Array(len).fill(null);
  const signal: (number | null)[] = new Array(len).fill(null);
  const histogram: (number | null)[] = new Array(len).fill(null);

  const emaFast = calculateEMA(closes, fastPeriod);
  const emaSlow = calculateEMA(closes, slowPeriod);

  const validMacdValues: number[] = [];
  const validMacdIndices: number[] = [];

  for (let i = 0; i < len; i++) {
    const f = emaFast[i];
    const s = emaSlow[i];
    if (f !== null && s !== null) {
      const val = f - s;
      macd[i] = val;
      validMacdValues.push(val);
      validMacdIndices.push(i);
    }
  }

  const sigEma = calculateEMA(validMacdValues, signalPeriod);
  for (let j = 0; j < sigEma.length; j++) {
    const sVal = sigEma[j];
    const origIdx = validMacdIndices[j];
    if (sVal !== null) {
      signal[origIdx] = sVal;
      const mVal = macd[origIdx];
      if (mVal !== null) {
        histogram[origIdx] = mVal - sVal;
      }
    }
  }

  return { macd, signal, histogram };
}

export function calculateATR(candles: OhlcCandle[], period = 14): (number | null)[] {
  const result: (number | null)[] = new Array(candles.length).fill(null);
  if (candles.length <= period || period <= 0) {
    return result;
  }

  const trs: number[] = new Array(candles.length).fill(0);
  trs[0] = candles[0].high - candles[0].low;
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const prevClose = candles[i - 1].close;
    trs[i] = Math.max(
      c.high - c.low,
      Math.abs(c.high - prevClose),
      Math.abs(c.low - prevClose),
    );
  }

  let trSum = 0;
  for (let i = 1; i <= period; i++) {
    trSum += trs[i];
  }
  let atr = trSum / period;
  result[period] = atr;

  for (let i = period + 1; i < candles.length; i++) {
    atr = (atr * (period - 1) + trs[i]) / period;
    result[i] = atr;
  }

  return result;
}

function getSlope(series: (number | null)[], atr: number | null): 'RISING' | 'FALLING' | 'FLAT' {
  const valid: number[] = [];
  for (let i = series.length - 1; i >= 0 && valid.length < 4; i--) {
    const v = series[i];
    if (v !== null) valid.unshift(v);
  }
  if (valid.length < 2) return 'FLAT';
  const delta = valid[valid.length - 1] - valid[0];
  const threshold = atr && atr > 0 ? atr * 0.04 : 0.05;
  if (delta > threshold) return 'RISING';
  if (delta < -threshold) return 'FALLING';
  return 'FLAT';
}

function lastNonNull(arr: (number | null)[]): number | null {
  for (let i = arr.length - 1; i >= 0; i--) {
    if (arr[i] !== null) return arr[i];
  }
  return null;
}

export function computeIndicatorSnapshot(candles: OhlcCandle[]): IndicatorSnapshot {
  const closes = candles.map((c) => c.close);

  const ema9Series = calculateEMA(closes, 9);
  const ema21Series = calculateEMA(closes, 21);
  const ema50Series = calculateEMA(closes, 50);
  const rsiSeries = calculateRSI(closes, 14);
  const macdSeries = calculateMACD(closes, 12, 26, 9);
  const atrSeries = calculateATR(candles, 14);

  const ema9 = lastNonNull(ema9Series);
  const ema21 = lastNonNull(ema21Series);
  const ema50 = lastNonNull(ema50Series);
  const rsi14 = lastNonNull(rsiSeries);
  const atr14 = lastNonNull(atrSeries);

  const macdLine = lastNonNull(macdSeries.macd);
  const macdSignal = lastNonNull(macdSeries.signal);
  const macdHistogram = lastNonNull(macdSeries.histogram);

  let macdPrevHistogram: number | null = null;
  for (let i = macdSeries.histogram.length - 2; i >= 0; i--) {
    if (macdSeries.histogram[i] !== null) {
      macdPrevHistogram = macdSeries.histogram[i];
      break;
    }
  }

  let atrBaseline50: number | null = null;
  const recentAtrs = atrSeries.slice(-50).filter((v): v is number => v !== null);
  if (recentAtrs.length >= 10) {
    atrBaseline50 = recentAtrs.reduce((acc, v) => acc + v, 0) / recentAtrs.length;
  }

  const atrRatio = atr14 !== null && atrBaseline50 !== null && atrBaseline50 > 0
    ? atr14 / atrBaseline50
    : null;

  let volatilityRegime: IndicatorSnapshot['volatilityRegime'] = 'UNAVAILABLE';
  if (atrRatio !== null) {
    if (atrRatio < 0.78) volatilityRegime = 'LOW';
    else if (atrRatio <= 1.25) volatilityRegime = 'NORMAL';
    else if (atrRatio <= 1.65) volatilityRegime = 'HIGH';
    else volatilityRegime = 'EXTREME';
  } else if (atr14 !== null) {
    volatilityRegime = 'NORMAL';
  }

  let rsiZone: IndicatorSnapshot['rsiZone'] = 'UNAVAILABLE';
  if (rsi14 !== null) {
    if (rsi14 >= 70) rsiZone = 'OVERBOUGHT';
    else if (rsi14 >= 53) rsiZone = 'BULLISH';
    else if (rsi14 > 47) rsiZone = 'NEUTRAL';
    else if (rsi14 > 30) rsiZone = 'BEARISH';
    else rsiZone = 'OVERSOLD';
  }

  let macdBias: IndicatorSnapshot['macdBias'] = 'NEUTRAL';
  if (macdLine !== null && macdSignal !== null && macdHistogram !== null) {
    if (macdHistogram > 0 && macdLine > macdSignal) {
      macdBias = 'BULLISH';
    } else if (macdHistogram < 0 && macdLine < macdSignal) {
      macdBias = 'BEARISH';
    }
  }

  return {
    ema9,
    ema21,
    ema50,
    ema9Slope: getSlope(ema9Series, atr14),
    ema21Slope: getSlope(ema21Series, atr14),
    ema50Slope: getSlope(ema50Series, atr14),
    rsi14,
    rsiZone,
    macdLine,
    macdSignal,
    macdHistogram,
    macdPrevHistogram,
    macdBias,
    atr14,
    atrBaseline50,
    atrRatio,
    volatilityRegime,
    ema9Series,
    ema21Series,
    ema50Series,
    rsiSeries,
    macdSeries,
    atrSeries,
  };
}
