import type {
  ExactTradePlan,
  IctConfig,
  RiskCheckItem,
  RiskValidationResult,
} from '../types/ict';

export interface RiskValidationInput {
  direction: 'UP' | 'DOWN';
  livePrice: number | null;
  feedHealthy: boolean;
  isStale: boolean;
  closed1mCount: number;
  isCooldownActive: boolean;
  tradePlan: ExactTradePlan | null;
  hasConfirmedMssOrCisd: boolean;
  hasConfirmedDisplacement: boolean;
  isProvisionalOnly: boolean;
  priceHasMissedZone: boolean;
  config: IctConfig;
}

/**
 * Hard Risk Management Validation Gate.
 * Operates completely independently from Confluence Scoring.
 * A high confluence score NEVER overrides a failed risk validation.
 */
export function validateTradeRisk(input: RiskValidationInput): RiskValidationResult {
  const {
    direction,
    livePrice,
    feedHealthy,
    isStale,
    closed1mCount,
    isCooldownActive,
    tradePlan,
    hasConfirmedMssOrCisd,
    hasConfirmedDisplacement,
    isProvisionalOnly,
    priceHasMissedZone,
    config,
  } = input;

  const isBull = direction === 'UP';
  const minRr = Math.max(1.0, config.minRiskRewardRatio);
  const checks: RiskCheckItem[] = [];

  // 1. Live non-stale data & sufficient bars
  const dataOk = feedHealthy && !isStale && livePrice !== null && closed1mCount >= 30;
  checks.push({
    id: 'rv-data',
    label: 'Live Non-Stale Data & Closed History',
    passed: dataOk,
    detail: dataOk
      ? `LIVE stream active (${closed1mCount} closed 1m bars)`
      : `Feed invalid (stale=${isStale}, bars=${closed1mCount}/30)`,
  });

  // 2. Capital cooldown check
  checks.push({
    id: 'rv-cooldown',
    label: 'Account Capital Protection Clear',
    passed: !isCooldownActive,
    detail: isCooldownActive ? 'Daily loss cooldown active — entries locked' : 'No cooldown active',
  });

  // 3. Required MSS / CISD confirmed on closed candles
  const mssOk = (!config.requireMssOrChoch || hasConfirmedMssOrCisd) && !isProvisionalOnly;
  checks.push({
    id: 'rv-mss',
    label: 'Closed-Candle MSS / CISD Confirmed',
    passed: mssOk,
    detail: isProvisionalOnly
      ? 'Only provisional unclosed structure available'
      : mssOk
        ? 'Confirmed closed-candle MSS/CHOCH/CISD present'
        : 'Required MSS/CISD unconfirmed',
  });

  // 4. Required displacement present
  const dispOk = !config.requireDisplacement || hasConfirmedDisplacement;
  checks.push({
    id: 'rv-disp',
    label: 'Displacement Impulse Confirmed',
    passed: dispOk,
    detail: dispOk ? 'ATR-qualified displacement present' : 'Required displacement absent',
  });

  // 5. Trade plan & entry zone non-inverted
  const zoneValid = Boolean(
    tradePlan &&
      Number.isFinite(tradePlan.entryZoneMin) &&
      Number.isFinite(tradePlan.entryZoneMax) &&
      Number.isFinite(tradePlan.preferredEntry) &&
      tradePlan.entryZoneMin > 0 &&
      tradePlan.entryZoneMax > tradePlan.entryZoneMin &&
      tradePlan.preferredEntry >= tradePlan.entryZoneMin &&
      tradePlan.preferredEntry <= tradePlan.entryZoneMax,
  );
  checks.push({
    id: 'rv-zone',
    label: 'Entry Zone Valid (Non-Inverted)',
    passed: zoneValid,
    detail:
      zoneValid && tradePlan
        ? `${tradePlan.entryZoneMin.toFixed(2)}–${tradePlan.entryZoneMax.toFixed(2)} (Pref ${tradePlan.preferredEntry.toFixed(2)})`
        : 'Missing or inverted entry zone',
  });

  // 6. Structural stop-loss side & positivity
  const stopValid = Boolean(
    tradePlan &&
      Number.isFinite(tradePlan.stopLoss) &&
      Number.isFinite(tradePlan.structuralInvalidationLevel) &&
      tradePlan.riskPoints > 0 &&
      (isBull
        ? tradePlan.stopLoss < tradePlan.entryZoneMin &&
          tradePlan.stopLoss <= tradePlan.structuralInvalidationLevel
        : tradePlan.stopLoss > tradePlan.entryZoneMax &&
          tradePlan.stopLoss >= tradePlan.structuralInvalidationLevel),
  );
  checks.push({
    id: 'rv-stop',
    label: `Structural Stop on Valid Side (${isBull ? 'Below Invalidation Low' : 'Above Invalidation High'})`,
    passed: stopValid,
    detail:
      stopValid && tradePlan
        ? `SL ${tradePlan.stopLoss.toFixed(2)} (Risk ${tradePlan.riskPoints.toFixed(2)} pts)`
        : 'Structural stop missing or on wrong side of entry',
  });

  // 7. Targets on valid side & properly ordered
  const targetsValid = Boolean(
    tradePlan &&
      Number.isFinite(tradePlan.target1) &&
      tradePlan.rewardPoints1 > 0 &&
      (isBull
        ? tradePlan.target1 > tradePlan.entryZoneMax &&
          (tradePlan.target2 === null || tradePlan.target2 >= tradePlan.target1) &&
          (tradePlan.target3 === null ||
            (tradePlan.target2 !== null && tradePlan.target3 >= tradePlan.target2))
        : tradePlan.target1 < tradePlan.entryZoneMin &&
          (tradePlan.target2 === null || tradePlan.target2 <= tradePlan.target1) &&
          (tradePlan.target3 === null ||
            (tradePlan.target2 !== null && tradePlan.target3 <= tradePlan.target2))),
  );
  checks.push({
    id: 'rv-targets',
    label: 'Targets Ordered on Valid Side of Entry',
    passed: targetsValid,
    detail:
      targetsValid && tradePlan
        ? `TP1 ${tradePlan.target1.toFixed(2)}${tradePlan.target2 !== null ? ` · TP2 ${tradePlan.target2.toFixed(2)}` : ''}`
        : 'Target missing or on wrong side of entry',
  });

  // 8. Price still executable (not already moved beyond zone or stopped out)
  const stopBreached = Boolean(
    tradePlan &&
      livePrice !== null &&
      (isBull ? livePrice <= tradePlan.stopLoss : livePrice >= tradePlan.stopLoss),
  );
  const executionWindowOk = !priceHasMissedZone && !stopBreached;
  checks.push({
    id: 'rv-executable',
    label: 'Price Has Not Missed or Invalidated Entry',
    passed: executionWindowOk,
    detail: stopBreached
      ? 'Spot already breached structural stop-loss'
      : priceHasMissedZone
        ? 'Price already moved beyond entry zone / hit target'
        : 'Entry window remains executable',
  });

  // 9. Minimum Risk/Reward gate (default 1:2, configurable)
  const rrOk = Boolean(
    tradePlan &&
      Number.isFinite(tradePlan.rrTarget1) &&
      tradePlan.rrTarget1 >= minRr,
  );
  checks.push({
    id: 'rv-rr',
    label: `Minimum Risk/Reward >= 1:${minRr.toFixed(1)}`,
    passed: rrOk,
    detail: tradePlan
      ? `Preferred R:R 1:${tradePlan.rrTarget1.toFixed(2)} (Zone ends 1:${tradePlan.rrAtZoneMin.toFixed(2)}–1:${tradePlan.rrAtZoneMax.toFixed(2)})`
      : 'R:R unavailable without valid entry/SL/TP1',
  });

  const rejectionReasons = checks.filter((c) => !c.passed).map((c) => `${c.label}: ${c.detail}`);
  return {
    passed: rejectionReasons.length === 0,
    checks,
    rejectionReasons,
  };
}
