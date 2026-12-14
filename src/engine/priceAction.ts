import type {
  IndicatorSnapshot,
  OhlcCandle,
  PriceActionAnalysis,
  PriceActionEvent,
  SwingPoint,
} from '../types/trading';

function clusterLevels(prices: number[], tolerance: number): number[] {
  if (prices.length === 0) return [];
  const sorted = [...prices].sort((a, b) => a - b);
  const clusters: number[][] = [];

  for (const p of sorted) {
    const lastCluster = clusters[clusters.length - 1];
    if (lastCluster && Math.abs(p - lastCluster[lastCluster.length - 1]) <= tolerance) {
      lastCluster.push(p);
    } else {
      clusters.push([p]);
    }
  }

  return clusters.map((cluster) => cluster.reduce((a, b) => a + b, 0) / cluster.length);
}

export function analyzePriceAction(
  candles: OhlcCandle[],
  indicators: IndicatorSnapshot,
  livePrice: number | null,
  durationMinutes = 5,
): PriceActionAnalysis {
  if (candles.length < 15) {
    return {
      structureTrend: 'SIDEWAYS',
      structureSummary: 'Insufficient candles to classify swing structure.',
      swingHighs: [],
      swingLows: [],
      recentSwingHigh: null,
      recentSwingLow: null,
      supportLevels: [],
      resistanceLevels: [],
      nearestSupport: null,
      nearestResistance: null,
      lastCandleDirection: 'UNAVAILABLE',
      activeCandleDirection: 'UNAVAILABLE',
      events: [],
      adverseExcursion: {
        up1mMax: null,
        down1mMax: null,
        upDurationAvg: null,
        upDurationMax: null,
        downDurationAvg: null,
        downDurationMax: null,
      },
    };
  }

  const atr = indicators.atr14 ?? Math.max(0.5, candles[candles.length - 1].high - candles[candles.length - 1].low);
  const refPrice = livePrice ?? candles[candles.length - 1].close;

  // Completed candles (exclude actively forming latest candle for confirmed patterns when needed)
  const closedCandles = candles.slice(0, -1);
  const activeCandle = candles[candles.length - 1];
  const lastClosed = closedCandles[closedCandles.length - 1] ?? activeCandle;

  const getCandleDir = (c: OhlcCandle): 'BULLISH' | 'BEARISH' | 'DOJI' => {
    const body = Math.abs(c.close - c.open);
    const range = c.high - c.low;
    if (range > 0 && body < range * 0.08) return 'DOJI';
    if (c.close > c.open) return 'BULLISH';
    if (c.close < c.open) return 'BEARISH';
    return 'DOJI';
  };

  const lastCandleDirection = getCandleDir(lastClosed);
  const activeCandleDirection = getCandleDir(activeCandle);

  // Fractal Swing Highs & Lows (left=3, right=2 on closed candles)
  const left = 3;
  const right = 2;
  const swingHighs: SwingPoint[] = [];
  const swingLows: SwingPoint[] = [];

  for (let i = left; i < closedCandles.length - right; i++) {
    const curr = closedCandles[i];
    let isHigh = true;
    let isLow = true;

    for (let j = i - left; j <= i + right; j++) {
      if (j === i) continue;
      if (closedCandles[j].high >= curr.high) isHigh = false;
      if (closedCandles[j].low <= curr.low) isLow = false;
    }

    if (isHigh) {
      swingHighs.push({ epoch: curr.epoch, index: i, price: curr.high, type: 'HIGH' });
    }
    if (isLow) {
      swingLows.push({ epoch: curr.epoch, index: i, price: curr.low, type: 'LOW' });
    }
  }

  // Label HH / LH on swingHighs and HL / LL on swingLows
  for (let i = 1; i < swingHighs.length; i++) {
    swingHighs[i].label = swingHighs[i].price > swingHighs[i - 1].price ? 'HH' : 'LH';
  }
  for (let i = 1; i < swingLows.length; i++) {
    swingLows[i].label = swingLows[i].price > swingLows[i - 1].price ? 'HL' : 'LL';
  }

  const recentHighs = swingHighs.slice(-4);
  const recentLows = swingLows.slice(-4);
  const latestHigh = recentHighs[recentHighs.length - 1] ?? null;
  const prevHigh = recentHighs[recentHighs.length - 2] ?? null;
  const latestLow = recentLows[recentLows.length - 1] ?? null;
  const prevLow = recentLows[recentLows.length - 2] ?? null;

  let structureTrend: 'BULLISH' | 'BEARISH' | 'SIDEWAYS' = 'SIDEWAYS';
  let structureSummary = 'Mixed or range-bound swing sequence.';

  if (latestHigh && prevHigh && latestLow && prevLow) {
    const isHH = latestHigh.price > prevHigh.price;
    const isHL = latestLow.price > prevLow.price;
    const isLH = latestHigh.price < prevHigh.price;
    const isLL = latestLow.price < prevLow.price;

    if (isHH && isHL) {
      structureTrend = 'BULLISH';
      structureSummary = 'Confirmed Higher Highs (HH) and Higher Lows (HL).';
    } else if (isLH && isLL) {
      structureTrend = 'BEARISH';
      structureSummary = 'Confirmed Lower Highs (LH) and Lower Lows (LL).';
    } else if (refPrice > latestHigh.price && isHL) {
      structureTrend = 'BULLISH';
      structureSummary = 'Higher Low holding with bullish breakout above prior swing high.';
    } else if (refPrice < latestLow.price && isLH) {
      structureTrend = 'BEARISH';
      structureSummary = 'Lower High holding with bearish breakdown below prior swing low.';
    } else {
      structureTrend = 'SIDEWAYS';
      structureSummary = `Consolidating between ${latestLow.price.toFixed(2)} and ${latestHigh.price.toFixed(2)}.`;
    }
  }

  // Support & Resistance clustering from recent 120 candles' swing points
  const lookbackStart = Math.max(0, closedCandles.length - 120);
  const relevantSwingHighPrices = swingHighs
    .filter((s) => s.index >= lookbackStart)
    .map((s) => s.price);
  const relevantSwingLowPrices = swingLows
    .filter((s) => s.index >= lookbackStart)
    .map((s) => s.price);

  const tolerance = atr * 0.4;
  const clusteredResistances = clusterLevels(relevantSwingHighPrices, tolerance)
    .filter((lvl) => lvl > refPrice)
    .sort((a, b) => a - b);
  const clusteredSupports = clusterLevels(relevantSwingLowPrices, tolerance)
    .filter((lvl) => lvl < refPrice)
    .sort((a, b) => b - a);

  const nearestResistance = clusteredResistances[0] ?? (latestHigh && latestHigh.price > refPrice ? latestHigh.price : null);
  const nearestSupport = clusteredSupports[0] ?? (latestLow && latestLow.price < refPrice ? latestLow.price : null);

  // Price Action Events (scanning recent 8 closed candles)
  const events: PriceActionEvent[] = [];
  const scanStart = Math.max(2, closedCandles.length - 8);

  // 1. Break of Structure (BOS) & Change of Character (CHoCH)
  if (latestHigh && latestLow) {
    const last3 = closedCandles.slice(-3);
    const brokeHighCandle = last3.find((c) => c.close > latestHigh.price);
    const brokeLowCandle = last3.find((c) => c.close < latestLow.price);

    if (brokeHighCandle) {
      if (latestHigh.label === 'LH' || structureTrend === 'BEARISH') {
        events.push({
          type: 'CHOCH_BULLISH',
          label: 'Bullish Change of Character',
          bias: 'BULLISH',
          epoch: brokeHighCandle.epoch,
          price: latestHigh.price,
          detail: `1m close broke above prior Lower High (${latestHigh.price.toFixed(2)}).`,
        });
      } else {
        events.push({
          type: 'BOS_BULLISH',
          label: 'Bullish Break of Structure',
          bias: 'BULLISH',
          epoch: brokeHighCandle.epoch,
          price: latestHigh.price,
          detail: `1m close extended above swing high (${latestHigh.price.toFixed(2)}).`,
        });
      }
    }

    if (brokeLowCandle) {
      if (latestLow.label === 'HL' || structureTrend === 'BULLISH') {
        events.push({
          type: 'CHOCH_BEARISH',
          label: 'Bearish Change of Character',
          bias: 'BEARISH',
          epoch: brokeLowCandle.epoch,
          price: latestLow.price,
          detail: `1m close broke below prior Higher Low (${latestLow.price.toFixed(2)}).`,
        });
      } else {
        events.push({
          type: 'BOS_BEARISH',
          label: 'Bearish Break of Structure',
          bias: 'BEARISH',
          epoch: brokeLowCandle.epoch,
          price: latestLow.price,
          detail: `1m close extended below swing low (${latestLow.price.toFixed(2)}).`,
        });
      }
    }
  }

  // 2. Liquidity Sweeps, False Breakouts, Rejection & Engulfing Candles
  for (let i = scanStart; i < closedCandles.length; i++) {
    const c = closedCandles[i];
    const prev = closedCandles[i - 1];
    const range = c.high - c.low;
    const body = Math.abs(c.close - c.open);
    const upperWick = c.high - Math.max(c.open, c.close);
    const lowerWick = Math.min(c.open, c.close) - c.low;

    // Liquidity Sweep against recent swing high/low
    if (latestHigh && c.high > latestHigh.price + atr * 0.12 && c.close < latestHigh.price) {
      events.push({
        type: 'LIQUIDITY_SWEEP_HIGH',
        label: 'Upper Liquidity Sweep',
        bias: 'BEARISH',
        epoch: c.epoch,
        price: c.high,
        detail: `Wick probed above ${latestHigh.price.toFixed(2)} to ${c.high.toFixed(2)} before rejecting back below.`,
      });
    }
    if (latestLow && c.low < latestLow.price - atr * 0.12 && c.close > latestLow.price) {
      events.push({
        type: 'LIQUIDITY_SWEEP_LOW',
        label: 'Lower Liquidity Sweep',
        bias: 'BULLISH',
        epoch: c.epoch,
        price: c.low,
        detail: `Wick probed below ${latestLow.price.toFixed(2)} to ${c.low.toFixed(2)} before reclaiming above.`,
      });
    }

    // False Breakout (prev closed outside swing, current snaps back inside)
    if (latestHigh && prev.close > latestHigh.price && c.close < latestHigh.price) {
      events.push({
        type: 'FALSE_BREAKOUT_HIGH',
        label: 'False Upside Breakout',
        bias: 'BEARISH',
        epoch: c.epoch,
        price: latestHigh.price,
        detail: `Failed hold above ${latestHigh.price.toFixed(2)}; snapped back inside range.`,
      });
    }
    if (latestLow && prev.close < latestLow.price && c.close > latestLow.price) {
      events.push({
        type: 'FALSE_BREAKOUT_LOW',
        label: 'False Downside Breakout',
        bias: 'BULLISH',
        epoch: c.epoch,
        price: latestLow.price,
        detail: `Failed breakdown below ${latestLow.price.toFixed(2)}; reclaimed inside range.`,
      });
    }

    // Rejection Candles
    if (range > atr * 0.5) {
      if (lowerWick >= body * 2.1 && lowerWick >= range * 0.55 && c.close >= c.low + range * 0.6) {
        events.push({
          type: 'BULLISH_REJECTION',
          label: 'Bullish Rejection Wick',
          bias: 'BULLISH',
          epoch: c.epoch,
          price: c.low,
          detail: `Long lower wick (${lowerWick.toFixed(2)} pts) rejecting downside pressure.`,
        });
      }
      if (upperWick >= body * 2.1 && upperWick >= range * 0.55 && c.close <= c.high - range * 0.6) {
        events.push({
          type: 'BEARISH_REJECTION',
          label: 'Bearish Rejection Wick',
          bias: 'BEARISH',
          epoch: c.epoch,
          price: c.high,
          detail: `Long upper wick (${upperWick.toFixed(2)} pts) rejecting upside pressure.`,
        });
      }
    }

    // Engulfing Candles
    const prevBody = Math.abs(prev.close - prev.open);
    if (body > atr * 0.38 && body > prevBody * 1.1) {
      if (prev.close < prev.open && c.close > c.open && c.close >= prev.open && c.open <= prev.close) {
        events.push({
          type: 'BULLISH_ENGULFING',
          label: 'Bullish Engulfing',
          bias: 'BULLISH',
          epoch: c.epoch,
          price: c.close,
          detail: `Bullish body (${body.toFixed(2)} pts) engulfed prior bearish bar.`,
        });
      }
      if (prev.close > prev.open && c.close < c.open && c.close <= prev.open && c.open >= prev.close) {
        events.push({
          type: 'BEARISH_ENGULFING',
          label: 'Bearish Engulfing',
          bias: 'BEARISH',
          epoch: c.epoch,
          price: c.close,
          detail: `Bearish body (${body.toFixed(2)} pts) engulfed prior bullish bar.`,
        });
      }
    }
  }

  // 3. Momentum Exhaustion check on most recent closed bars
  const recent4 = closedCandles.slice(-4);
  if (recent4.length === 4) {
    const netMove = recent4[3].close - recent4[0].open;
    const rsi = indicators.rsi14;
    if (netMove > atr * 2.4 && rsi !== null && rsi >= 72) {
      events.push({
        type: 'BULLISH_EXHAUSTION',
        label: 'Upside Momentum Exhaustion',
        bias: 'CAUTION',
        epoch: recent4[3].epoch,
        price: recent4[3].close,
        detail: `Extended +${netMove.toFixed(2)} pt 4m surge with RSI at ${rsi.toFixed(1)} (overbought stretch).`,
      });
    } else if (netMove < -atr * 2.4 && rsi !== null && rsi <= 28) {
      events.push({
        type: 'BEARISH_EXHAUSTION',
        label: 'Downside Momentum Exhaustion',
        bias: 'CAUTION',
        epoch: recent4[3].epoch,
        price: recent4[3].close,
        detail: `Extended ${netMove.toFixed(2)} pt 4m drop with RSI at ${rsi.toFixed(1)} (oversold stretch).`,
      });
    }
  }

  // Deduplicate events by type (keep latest) and sort newest first
  const deduped = new Map<string, PriceActionEvent>();
  for (const ev of events) {
    deduped.set(ev.type, ev);
  }
  const sortedEvents = Array.from(deduped.values()).sort((a, b) => b.epoch - a.epoch);

  // Recent Adverse Price Excursion (MAE) over last 30 1m bars & rolling N-minute duration windows
  const maeWindow = closedCandles.slice(-30);
  let up1mMax = 0;
  let down1mMax = 0;
  for (const c of maeWindow) {
    up1mMax = Math.max(up1mMax, Math.max(0, c.open - c.low));
    down1mMax = Math.max(down1mMax, Math.max(0, c.high - c.open));
  }

  const dur = Math.max(1, Math.min(30, Math.round(durationMinutes)));
  const rollingCandles = closedCandles.slice(-Math.min(closedCandles.length, 60));
  const upExcursions: number[] = [];
  const downExcursions: number[] = [];

  for (let i = 0; i <= rollingCandles.length - dur; i++) {
    const entryOpen = rollingCandles[i].open;
    let minLow = Infinity;
    let maxHigh = -Infinity;
    for (let j = i; j < i + dur; j++) {
      minLow = Math.min(minLow, rollingCandles[j].low);
      maxHigh = Math.max(maxHigh, rollingCandles[j].high);
    }
    upExcursions.push(Math.max(0, entryOpen - minLow));
    downExcursions.push(Math.max(0, maxHigh - entryOpen));
  }

  const avg = (arr: number[]) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
  const max = (arr: number[]) => (arr.length ? Math.max(...arr) : null);

  return {
    structureTrend,
    structureSummary,
    swingHighs,
    swingLows,
    recentSwingHigh: latestHigh?.price ?? null,
    recentSwingLow: latestLow?.price ?? null,
    supportLevels: clusteredSupports.slice(0, 3),
    resistanceLevels: clusteredResistances.slice(0, 3),
    nearestSupport,
    nearestResistance,
    lastCandleDirection,
    activeCandleDirection,
    events: sortedEvents.slice(0, 8),
    adverseExcursion: {
      up1mMax: maeWindow.length ? up1mMax : null,
      down1mMax: maeWindow.length ? down1mMax : null,
      upDurationAvg: avg(upExcursions),
      upDurationMax: max(upExcursions),
      downDurationAvg: avg(downExcursions),
      downDurationMax: max(downExcursions),
    },
  };
}
