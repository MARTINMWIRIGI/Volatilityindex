import type {
  BarrierEvaluation,
  ConnectionStatus,
  IndicatorSnapshot,
  OhlcCandle,
  PriceActionAnalysis,
  SignalDecision,
  SignalEvaluation,
  SignalRuleCheck,
  TurboConfig,
} from '../types/trading';

export function computeBarrierEvaluation(
  direction: 'UP' | 'DOWN',
  livePrice: number | null,
  turboConfig: TurboConfig,
  indicators: IndicatorSnapshot,
  priceAction: PriceActionAnalysis,
): BarrierEvaluation {
  const refPrice = livePrice ?? 0;
  const atr14 = indicators.atr14;
  const durationMinutes = Math.max(1, turboConfig.durationMinutes);
  const durationEnvelopePoints = atr14 !== null ? atr14 * Math.sqrt(durationMinutes) : null;

  let relevantBarrierPrice = refPrice;
  if (turboConfig.barrierInputMode === 'distance') {
    relevantBarrierPrice =
      direction === 'UP'
        ? refPrice - turboConfig.barrierDistance
        : refPrice + turboConfig.barrierDistance;
  } else {
    relevantBarrierPrice = turboConfig.barrierPrice;
  }

  // For UP: price must stay ABOVE lower barrier (distance = price - barrier)
  // For DOWN: price must stay BELOW upper barrier (distance = barrier - price)
  const rawDistance =
    direction === 'UP' ? refPrice - relevantBarrierPrice : relevantBarrierPrice - refPrice;
  const isKnockedOutNow = livePrice !== null ? rawDistance <= 0 : false;
  const distancePoints = Math.max(0, rawDistance);
  const distancePercent = refPrice > 0 ? (distancePoints / refPrice) * 100 : 0;

  const recentAdverseExcursion =
    direction === 'UP'
      ? priceAction.adverseExcursion.upDurationMax ?? priceAction.adverseExcursion.up1mMax
      : priceAction.adverseExcursion.downDurationMax ?? priceAction.adverseExcursion.down1mMax;

  const clearanceToAtrRatio = atr14 !== null && atr14 > 0 ? rawDistance / atr14 : null;
  const clearanceToEnvelopeRatio =
    durationEnvelopePoints !== null && durationEnvelopePoints > 0
      ? rawDistance / durationEnvelopePoints
      : null;

  let clearanceStatus: BarrierEvaluation['clearanceStatus'] = 'MARGINAL';
  if (isKnockedOutNow) {
    clearanceStatus = 'BREACHED';
  } else if (
    clearanceToAtrRatio !== null &&
    clearanceToAtrRatio >= 1.5 &&
    (recentAdverseExcursion === null || rawDistance >= recentAdverseExcursion * 1.15)
  ) {
    clearanceStatus = 'STRONG';
  } else if (
    (clearanceToAtrRatio !== null && clearanceToAtrRatio < 1.1) ||
    (recentAdverseExcursion !== null && rawDistance < recentAdverseExcursion * 0.95)
  ) {
    clearanceStatus = 'UNFAVOURABLE';
  }

  return {
    direction,
    relevantBarrierPrice,
    barrierTypeLabel: direction === 'UP' ? 'Lower Knock-Out Barrier' : 'Upper Knock-Out Barrier',
    distancePoints,
    distancePercent,
    isKnockedOutNow,
    atr14,
    durationEnvelopePoints,
    clearanceToAtrRatio,
    clearanceToEnvelopeRatio,
    recentAdverseExcursion,
    clearanceStatus,
  };
}

export function evaluateTurboSignal(params: {
  connectionStatus: ConnectionStatus;
  isStale: boolean;
  candles1m: OhlcCandle[];
  livePrice: number | null;
  indicators: IndicatorSnapshot;
  priceAction: PriceActionAnalysis;
  turboConfig: TurboConfig;
}): SignalEvaluation {
  const {
    connectionStatus,
    isStale,
    candles1m,
    livePrice,
    indicators,
    priceAction,
    turboConfig,
  } = params;

  const feedHealthy =
    connectionStatus === 'LIVE' &&
    !isStale &&
    livePrice !== null &&
    candles1m.length >= 60 &&
    indicators.ema50 !== null &&
    indicators.atr14 !== null &&
    indicators.rsi14 !== null &&
    indicators.macdHistogram !== null;

  const upBarrier = computeBarrierEvaluation('UP', livePrice, turboConfig, indicators, priceAction);
  const downBarrier = computeBarrierEvaluation('DOWN', livePrice, turboConfig, indicators, priceAction);
  const selectedBarrier = turboConfig.direction === 'UP' ? upBarrier : downBarrier;

  const atr = indicators.atr14 ?? 1;
  const refPrice = livePrice ?? candles1m[candles1m.length - 1]?.close ?? 0;

  // Rule 1: Market Structure
  const hasBullishStructure =
    priceAction.structureTrend === 'BULLISH' ||
    priceAction.events.some((e) => e.type === 'BOS_BULLISH' || e.type === 'CHOCH_BULLISH');
  const hasBearishStructure =
    priceAction.structureTrend === 'BEARISH' ||
    priceAction.events.some((e) => e.type === 'BOS_BEARISH' || e.type === 'CHOCH_BEARISH');

  // Rule 2: Price vs EMA 21 & EMA 50
  const priceAboveEmas =
    indicators.ema21 !== null &&
    indicators.ema50 !== null &&
    refPrice > indicators.ema21 &&
    refPrice > indicators.ema50;
  const priceBelowEmas =
    indicators.ema21 !== null &&
    indicators.ema50 !== null &&
    refPrice < indicators.ema21 &&
    refPrice < indicators.ema50;

  // Rule 3: EMA 9 vs EMA 21 Alignment & Slope (avoid tangled sideways EMAs)
  const emaSpread =
    indicators.ema9 !== null && indicators.ema21 !== null
      ? indicators.ema9 - indicators.ema21
      : 0;
  const emaTangled = Math.abs(emaSpread) < atr * 0.12;
  const ema9Above21 =
    indicators.ema9 !== null &&
    indicators.ema21 !== null &&
    indicators.ema9 > indicators.ema21 &&
    !emaTangled &&
    indicators.ema9Slope !== 'FALLING';
  const ema9Below21 =
    indicators.ema9 !== null &&
    indicators.ema21 !== null &&
    indicators.ema9 < indicators.ema21 &&
    !emaTangled &&
    indicators.ema9Slope !== 'RISING';

  // Rule 4: Positive / Negative Momentum (MACD + RSI not exhausted)
  const hist = indicators.macdHistogram ?? 0;
  const prevHist = indicators.macdPrevHistogram ?? 0;
  const rsi = indicators.rsi14 ?? 50;
  const histRising = hist > prevHist;
  const histFalling = hist < prevHist;

  const bullishExhaustion = priceAction.events.some((e) => e.type === 'BULLISH_EXHAUSTION');
  const bearishExhaustion = priceAction.events.some((e) => e.type === 'BEARISH_EXHAUSTION');

  const positiveMomentum =
    indicators.macdBias === 'BULLISH' &&
    (hist > 0 || histRising) &&
    rsi >= 51 &&
    rsi < 74 &&
    !bullishExhaustion;

  const negativeMomentum =
    indicators.macdBias === 'BEARISH' &&
    (hist < 0 || histFalling) &&
    rsi <= 49 &&
    rsi > 26 &&
    !bearishExhaustion;

  // Rule 5: Candle Confirmation (closed + active bar alignment & no immediate adverse trap)
  const hasBullishTrap = priceAction.events.some(
    (e) => e.type === 'FALSE_BREAKOUT_HIGH' || e.type === 'LIQUIDITY_SWEEP_HIGH',
  );
  const hasBearishTrap = priceAction.events.some(
    (e) => e.type === 'FALSE_BREAKOUT_LOW' || e.type === 'LIQUIDITY_SWEEP_LOW',
  );
  const hasBullishCandleSignal =
    (priceAction.lastCandleDirection === 'BULLISH' ||
      priceAction.events.some((e) => e.type === 'BULLISH_ENGULFING' || e.type === 'BULLISH_REJECTION')) &&
    priceAction.activeCandleDirection !== 'BEARISH' &&
    !hasBullishTrap;
  const hasBearishCandleSignal =
    (priceAction.lastCandleDirection === 'BEARISH' ||
      priceAction.events.some((e) => e.type === 'BEARISH_ENGULFING' || e.type === 'BEARISH_REJECTION')) &&
    priceAction.activeCandleDirection !== 'BULLISH' &&
    !hasBearishTrap;

  // Rule 6: Adequate Barrier Clearance
  const upClearanceOk =
    !upBarrier.isKnockedOutNow && upBarrier.clearanceStatus !== 'UNFAVOURABLE';
  const downClearanceOk =
    !downBarrier.isKnockedOutNow && downBarrier.clearanceStatus !== 'UNFAVOURABLE';

  const rulesChecklist: SignalRuleCheck[] = [
    {
      id: 'structure',
      label: '1m Market Structure',
      upMet: hasBullishStructure && priceAction.structureTrend !== 'BEARISH',
      downMet: hasBearishStructure && priceAction.structureTrend !== 'BULLISH',
      detail: priceAction.structureSummary,
    },
    {
      id: 'ema_price',
      label: 'Price vs EMA 21 & EMA 50',
      upMet: priceAboveEmas,
      downMet: priceBelowEmas,
      detail:
        indicators.ema21 !== null && indicators.ema50 !== null
          ? `Price ${refPrice.toFixed(2)} | EMA21 ${indicators.ema21.toFixed(2)} | EMA50 ${indicators.ema50.toFixed(2)}`
          : 'Waiting for EMA 21/50 warm-up',
    },
    {
      id: 'ema_cross',
      label: 'EMA 9 vs EMA 21 Alignment',
      upMet: ema9Above21,
      downMet: ema9Below21,
      detail:
        indicators.ema9 !== null && indicators.ema21 !== null
          ? `EMA9 ${indicators.ema9.toFixed(2)} (${indicators.ema9Slope}) vs EMA21 ${indicators.ema21.toFixed(2)}`
          : 'Waiting for EMA 9/21 warm-up',
    },
    {
      id: 'momentum',
      label: 'Momentum (MACD 12,26,9 & RSI 14)',
      upMet: positiveMomentum,
      downMet: negativeMomentum,
      detail:
        indicators.rsi14 !== null && indicators.macdHistogram !== null
          ? `RSI ${indicators.rsi14.toFixed(1)} (${indicators.rsiZone}) | MACD Hist ${indicators.macdHistogram.toFixed(3)}`
          : 'Waiting for momentum indicators',
    },
    {
      id: 'candle',
      label: '1m Candle & Trap Confirmation',
      upMet: hasBullishCandleSignal,
      downMet: hasBearishCandleSignal,
      detail: `Last closed: ${priceAction.lastCandleDirection} | Active: ${priceAction.activeCandleDirection}`,
    },
    {
      id: 'barrier',
      label: 'Turbo Barrier Clearance',
      upMet: upClearanceOk,
      downMet: downClearanceOk,
      detail: `UP clear ${upBarrier.distancePoints.toFixed(2)} pts (${upBarrier.clearanceStatus}) | DOWN clear ${downBarrier.distancePoints.toFixed(2)} pts (${downBarrier.clearanceStatus})`,
    },
  ];

  const upScore = rulesChecklist.filter((r) => r.upMet).length;
  const downScore = rulesChecklist.filter((r) => r.downMet).length;

  let decision: SignalDecision = 'WAIT';
  const reasons: string[] = [];
  const supportingIndicators: string[] = [];
  const conflictingIndicators: string[] = [];

  if (!feedHealthy) {
    decision = 'WAIT';
    if (connectionStatus !== 'LIVE') {
      reasons.push(`Market feed is ${connectionStatus}; directional signals are disabled.`);
    }
    if (isStale) {
      reasons.push('Live tick feed is stale (>5s without tick update).');
    }
    if (candles1m.length < 60) {
      reasons.push(`Loaded ${candles1m.length}/60 minimum 1-minute candles required for EMA 50 and structure.`);
    }
  } else {
    const upAllMet = upScore === rulesChecklist.length;
    const downAllMet = downScore === rulesChecklist.length;

    if (upAllMet && !downAllMet) {
      decision = 'UP';
    } else if (downAllMet && !upAllMet) {
      decision = 'DOWN';
    } else {
      decision = 'WAIT';
    }

    if (decision === 'UP') {
      reasons.push('All 6 bullish 1-minute structure, trend, momentum, candle, and lower-barrier criteria are aligned.');
      supportingIndicators.push(`Market structure: ${priceAction.structureSummary}`);
      supportingIndicators.push(`Price (${refPrice.toFixed(2)}) trading above EMA 21 (${indicators.ema21!.toFixed(2)}) and EMA 50 (${indicators.ema50!.toFixed(2)})`);
      supportingIndicators.push(`EMA 9 (${indicators.ema9!.toFixed(2)}) above EMA 21 with ${indicators.ema9Slope.toLowerCase()} slope`);
      supportingIndicators.push(`RSI 14 at ${rsi.toFixed(1)} and positive MACD histogram (${hist.toFixed(3)})`);
      supportingIndicators.push(`Lower barrier clearance of ${upBarrier.distancePoints.toFixed(2)} pts (${upBarrier.clearanceToAtrRatio?.toFixed(2) ?? '—'}x ATR14)`);
      if (priceAction.nearestResistance !== null) {
        const roomToRes = priceAction.nearestResistance - refPrice;
        if (roomToRes < atr * 0.9) {
          conflictingIndicators.push(`Nearest resistance at ${priceAction.nearestResistance.toFixed(2)} is only ${roomToRes.toFixed(2)} pts overhead`);
        }
      }
    } else if (decision === 'DOWN') {
      reasons.push('All 6 bearish 1-minute structure, trend, momentum, candle, and upper-barrier criteria are aligned.');
      supportingIndicators.push(`Market structure: ${priceAction.structureSummary}`);
      supportingIndicators.push(`Price (${refPrice.toFixed(2)}) trading below EMA 21 (${indicators.ema21!.toFixed(2)}) and EMA 50 (${indicators.ema50!.toFixed(2)})`);
      supportingIndicators.push(`EMA 9 (${indicators.ema9!.toFixed(2)}) below EMA 21 with ${indicators.ema9Slope.toLowerCase()} slope`);
      supportingIndicators.push(`RSI 14 at ${rsi.toFixed(1)} and negative MACD histogram (${hist.toFixed(3)})`);
      supportingIndicators.push(`Upper barrier clearance of ${downBarrier.distancePoints.toFixed(2)} pts (${downBarrier.clearanceToAtrRatio?.toFixed(2) ?? '—'}x ATR14)`);
      if (priceAction.nearestSupport !== null) {
        const roomToSup = refPrice - priceAction.nearestSupport;
        if (roomToSup < atr * 0.9) {
          conflictingIndicators.push(`Nearest support at ${priceAction.nearestSupport.toFixed(2)} is only ${roomToSup.toFixed(2)} pts below`);
        }
      }
    } else {
      // Explain explicitly why WAIT is the disciplined choice
      if (priceAction.structureTrend === 'SIDEWAYS') {
        reasons.push('Sideways / ranging 1-minute structure without clear directional sequence.');
      }
      if (emaTangled) {
        reasons.push('EMA 9 and EMA 21 are compressed within 0.12x ATR, indicating choppy consolidation.');
      }
      if (bullishExhaustion || bearishExhaustion) {
        reasons.push('Momentum exhaustion detected after an extended 4-minute move; chasing risks sharp mean reversion.');
      }
      if (hasBullishTrap || hasBearishTrap) {
        reasons.push('Recent liquidity sweep or false breakout detected; waiting for clean confirmation.');
      }
      if (!upClearanceOk && upScore >= 4) {
        reasons.push(`Lower barrier clearance (${upBarrier.distancePoints.toFixed(2)} pts) is unfavourable relative to recent volatility.`);
      }
      if (!downClearanceOk && downScore >= 4) {
        reasons.push(`Upper barrier clearance (${downBarrier.distancePoints.toFixed(2)} pts) is unfavourable relative to recent volatility.`);
      }
      if (reasons.length === 0) {
        reasons.push(
          `Mixed technical alignment (UP ${upScore}/${rulesChecklist.length} rules, DOWN ${downScore}/${rulesChecklist.length} rules); standing aside protects capital.`,
        );
      }

      // Populate supporting vs conflicting based on stronger side
      const dominantSide = upScore >= downScore ? 'UP' : 'DOWN';
      for (const rule of rulesChecklist) {
        const met = dominantSide === 'UP' ? rule.upMet : rule.downMet;
        if (met) {
          supportingIndicators.push(`${rule.label}: ${rule.detail}`);
        } else {
          conflictingIndicators.push(`${rule.label} (${dominantSide} unmet): ${rule.detail}`);
        }
      }
    }
  }

  const maxAligned = Math.max(upScore, downScore);
  let setupQuality: SignalEvaluation['setupQuality'] = 'LOW / NO ALIGNMENT';
  if (feedHealthy && (decision === 'UP' || decision === 'DOWN')) {
    setupQuality = 'HIGH ALIGNMENT';
  } else if (feedHealthy && maxAligned >= 4) {
    setupQuality = 'MODERATE ALIGNMENT';
  }

  const momentumState = !feedHealthy
    ? 'Unavailable'
    : indicators.macdBias === 'BULLISH' && rsi >= 53
      ? 'Positive Bullish Momentum'
      : indicators.macdBias === 'BEARISH' && rsi <= 47
        ? 'Negative Bearish Momentum'
        : 'Weak / Neutral Momentum';

  return {
    decision,
    setupQuality,
    alignedCount: decision === 'DOWN' ? downScore : decision === 'UP' ? upScore : maxAligned,
    totalRules: rulesChecklist.length,
    reasons,
    supportingIndicators,
    conflictingIndicators,
    relevantLevels: {
      support: priceAction.nearestSupport,
      resistance: priceAction.nearestResistance,
      swingHigh: priceAction.recentSwingHigh,
      swingLow: priceAction.recentSwingLow,
    },
    volatilitySummary: {
      atr14: indicators.atr14,
      regime: indicators.volatilityRegime,
      momentumState,
    },
    rulesChecklist,
    barrierEvaluation: decision === 'UP' ? upBarrier : decision === 'DOWN' ? downBarrier : selectedBarrier,
    feedHealthy,
  };
}
