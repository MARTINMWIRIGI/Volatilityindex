import { computeIndicatorSnapshot } from './indicators';
import { analyzeIctMarket, evaluateIctEntryDecision } from './ictEngine';
import { analyzePriceAction } from './priceAction';
import type {
  BacktestSummary,
  BacktestTradeRecord,
  HtfAlignmentStatus,
  IctConfig,
} from '../types/ict';
import type { OhlcCandle, TurboConfig } from '../types/trading';

/**
 * Historical Backtester with strict bar-by-bar simulation and ZERO look-ahead bias.
 * At bar `i`, only closed 1m candles [0..i] and 5m/15m candles whose full bucket
 * has closed at or before `candles1m[i].epoch + 60` are visible to the engine.
 */
export function runIctHistoricalBacktest(params: {
  candles1m: OhlcCandle[];
  candles5m: OhlcCandle[];
  candles15m: OhlcCandle[];
  ictConfig: IctConfig;
  turboConfig: TurboConfig;
}): BacktestSummary {
  const { candles1m, candles5m, candles15m, ictConfig, turboConfig } = params;

  const emptyAlignment: Record<
    HtfAlignmentStatus,
    { count: number; wins: number; winRate: number }
  > = {
    ALIGNED_BULLISH: { count: 0, wins: 0, winRate: 0 },
    ALIGNED_BEARISH: { count: 0, wins: 0, winRate: 0 },
    CONFLICTING: { count: 0, wins: 0, winRate: 0 },
    NEUTRAL: { count: 0, wins: 0, winRate: 0 },
  };

  if (candles1m.length < 75) {
    return {
      totalBarsEvaluated: 0,
      totalSignalsFound: 0,
      enterUpCount: 0,
      enterDownCount: 0,
      waitCount: 0,
      wins: 0,
      losses: 0,
      winRate: 0,
      netSimulatedPnl: 0,
      byDirection: {
        UP: { count: 0, wins: 0, winRate: 0, pnl: 0 },
        DOWN: { count: 0, wins: 0, winRate: 0, pnl: 0 },
      },
      byAlignment: emptyAlignment,
      byVolatility: {},
      trades: [],
    };
  }

  const trades: BacktestTradeRecord[] = [];
  const durationBars = Math.max(1, Math.min(30, turboConfig.durationMinutes));
  const warmup = 60;
  let waitCount = 0;
  let enterUpCount = 0;
  let enterDownCount = 0;
  let cooldownUntilBar = -1;

  for (let i = warmup; i < candles1m.length - durationBars - 1; i++) {
    if (i <= cooldownUntilBar) continue;

    const slice1m = candles1m.slice(0, i + 1);
    const barCloseEpoch = candles1m[i].epoch + 60;

    // Strictly closed HTF candles up to barCloseEpoch (no future bar leakage)
    const slice5m = candles5m.filter((c) => c.epoch + 300 <= barCloseEpoch);
    const slice15m = candles15m.filter((c) => c.epoch + 900 <= barCloseEpoch);

    const closedPrice = candles1m[i].close;
    const indicators = computeIndicatorSnapshot(slice1m);
    const pa = analyzePriceAction(slice1m, indicators, closedPrice, durationBars);

    const ict = analyzeIctMarket({
      candles1m: slice1m,
      candles5m: slice5m,
      candles15m: slice15m,
      livePrice: closedPrice,
      config: ictConfig,
      hasFormingTail: false,
    });

    // Test both UP and DOWN compatibility cleanly against user's barrier distance
    const evalUp = evaluateIctEntryDecision({
      connectionStatus: 'LIVE',
      isStale: false,
      candles1m: slice1m,
      livePrice: closedPrice,
      indicators,
      ict,
      ictConfig,
      turboConfig: { ...turboConfig, direction: 'UP', barrierInputMode: 'distance' },
      isCooldownActive: false,
      todayTrades: 0,
      maxDailyTrades: 999,
      consecutiveLosses: 0,
      maxConsecutiveLosses: 999,
      recentAdverseExcursionUp: pa.adverseExcursion.upDurationMax,
      recentAdverseExcursionDown: pa.adverseExcursion.downDurationMax,
      hasFormingTail: false,
    });

    const evalDown = evaluateIctEntryDecision({
      connectionStatus: 'LIVE',
      isStale: false,
      candles1m: slice1m,
      livePrice: closedPrice,
      indicators,
      ict,
      ictConfig,
      turboConfig: { ...turboConfig, direction: 'DOWN', barrierInputMode: 'distance' },
      isCooldownActive: false,
      todayTrades: 0,
      maxDailyTrades: 999,
      consecutiveLosses: 0,
      maxConsecutiveLosses: 999,
      recentAdverseExcursionUp: pa.adverseExcursion.upDurationMax,
      recentAdverseExcursionDown: pa.adverseExcursion.downDurationMax,
      hasFormingTail: false,
    });

    const chosen =
      evalUp.decision === 'ENTER UP'
        ? evalUp
        : evalDown.decision === 'ENTER DOWN'
          ? evalDown
          : null;

    if (!chosen || (chosen.decision !== 'ENTER UP' && chosen.decision !== 'ENTER DOWN')) {
      waitCount += 1;
      continue;
    }

    if (chosen.decision === 'ENTER UP') enterUpCount += 1;
    else enterDownCount += 1;

    const entryPrice = candles1m[i + 1].open;
    const barrierDist =
      turboConfig.barrierInputMode === 'distance'
        ? turboConfig.barrierDistance
        : Math.max(1, chosen.barrierDistancePoints ?? 12);
    const barrierPrice =
      chosen.decision === 'ENTER UP' ? entryPrice - barrierDist : entryPrice + barrierDist;

    let knockedOut = false;
    let exitPrice = candles1m[i + durationBars].close;
    let barsHeld = durationBars;

    // Conservative bar-by-bar knock-out check across contract duration
    for (let k = i + 1; k <= i + durationBars; k++) {
      const fwd = candles1m[k];
      if (chosen.decision === 'ENTER UP' && fwd.low <= barrierPrice) {
        knockedOut = true;
        barsHeld = k - i;
        break;
      }
      if (chosen.decision === 'ENTER DOWN' && fwd.high >= barrierPrice) {
        knockedOut = true;
        barsHeld = k - i;
        break;
      }
    }

    let simulatedPnl = -turboConfig.stake;
    let outcome: 'WIN' | 'LOSS' = 'LOSS';
    let exitReason: BacktestTradeRecord['exitReason'] = 'BARRIER_TOUCHED';

    if (!knockedOut) {
      const distanceBeyondBarrier =
        chosen.decision === 'ENTER UP'
          ? Math.max(0, exitPrice - barrierPrice)
          : Math.max(0, barrierPrice - exitPrice);
      const payout = distanceBeyondBarrier * turboConfig.payoutPerPoint;
      simulatedPnl = Number((payout - turboConfig.stake).toFixed(2));
      if (simulatedPnl > 0) {
        outcome = 'WIN';
        exitReason = 'TARGET_OR_EXPIRY_PROFIT';
      } else {
        outcome = 'LOSS';
        exitReason = 'INVALIDATED_OR_LOSS';
      }
    }

    trades.push({
      id: `bt-${candles1m[i].epoch}`,
      entryCandleEpoch: candles1m[i + 1].epoch,
      decision: chosen.decision,
      entryPrice,
      invalidationLevel: chosen.invalidationLevel ?? barrierPrice,
      liquidityTarget: chosen.liquidityTarget,
      barrierPrice,
      htfAlignment: chosen.htfAlignment,
      volatilityRegime: indicators.volatilityRegime,
      confluenceScore: chosen.confluenceScore,
      outcome,
      exitReason,
      simulatedPnl,
      barsHeld,
    });

    cooldownUntilBar = i + durationBars;
  }

  const wins = trades.filter((t) => t.outcome === 'WIN').length;
  const losses = trades.length - wins;
  const netSimulatedPnl = Number(
    trades.reduce((sum, t) => sum + t.simulatedPnl, 0).toFixed(2),
  );

  const upTrades = trades.filter((t) => t.decision === 'ENTER UP');
  const downTrades = trades.filter((t) => t.decision === 'ENTER DOWN');

  const byAlignment = { ...emptyAlignment };
  for (const t of trades) {
    const slot = byAlignment[t.htfAlignment];
    slot.count += 1;
    if (t.outcome === 'WIN') slot.wins += 1;
  }
  (Object.keys(byAlignment) as HtfAlignmentStatus[]).forEach((k) => {
    const s = byAlignment[k];
    s.winRate = s.count > 0 ? (s.wins / s.count) * 100 : 0;
  });

  const byVolatility: Record<string, { count: number; wins: number; winRate: number }> = {};
  for (const t of trades) {
    if (!byVolatility[t.volatilityRegime]) {
      byVolatility[t.volatilityRegime] = { count: 0, wins: 0, winRate: 0 };
    }
    byVolatility[t.volatilityRegime].count += 1;
    if (t.outcome === 'WIN') byVolatility[t.volatilityRegime].wins += 1;
  }
  Object.keys(byVolatility).forEach((k) => {
    const s = byVolatility[k];
    s.winRate = s.count > 0 ? (s.wins / s.count) * 100 : 0;
  });

  return {
    totalBarsEvaluated: Math.max(0, candles1m.length - durationBars - warmup - 1),
    totalSignalsFound: trades.length,
    enterUpCount,
    enterDownCount,
    waitCount,
    wins,
    losses,
    winRate: trades.length > 0 ? (wins / trades.length) * 100 : 0,
    netSimulatedPnl,
    byDirection: {
      UP: {
        count: upTrades.length,
        wins: upTrades.filter((t) => t.outcome === 'WIN').length,
        winRate:
          upTrades.length > 0
            ? (upTrades.filter((t) => t.outcome === 'WIN').length / upTrades.length) * 100
            : 0,
        pnl: Number(upTrades.reduce((s, t) => s + t.simulatedPnl, 0).toFixed(2)),
      },
      DOWN: {
        count: downTrades.length,
        wins: downTrades.filter((t) => t.outcome === 'WIN').length,
        winRate:
          downTrades.length > 0
            ? (downTrades.filter((t) => t.outcome === 'WIN').length / downTrades.length) * 100
            : 0,
        pnl: Number(downTrades.reduce((s, t) => s + t.simulatedPnl, 0).toFixed(2)),
      },
    },
    byAlignment,
    byVolatility,
    trades: trades.slice().reverse(),
  };
}
