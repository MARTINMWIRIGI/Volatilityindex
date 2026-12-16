import { aggregateCandles } from './candleAggregator';
import { analyzeMultiTimeframeIct, evaluateMtfTradeDecision } from './mtfEngine';
import type {
  BacktestMetricsSlice,
  BacktestSetupStatus,
  BacktestSummary,
  BacktestTradeRecord,
  HtfAlignmentStatus,
  IctConfig,
} from '../types/ict';
import type { ChartInterval, OhlcCandle, TurboConfig } from '../types/trading';

function computeMetricsSlice(records: BacktestTradeRecord[]): BacktestMetricsSlice {
  const executed = records.filter((r) => r.outcome === 'WIN' || r.outcome === 'LOSS');
  const wins = executed.filter((r) => r.outcome === 'WIN');
  const losses = executed.filter((r) => r.outcome === 'LOSS');
  const missedCount = records.filter((r) => r.outcome === 'MISSED').length;
  const invalidatedCount = records.filter((r) => r.outcome === 'INVALIDATED').length;
  const rejectedCount = records.filter((r) => r.outcome === 'REJECTED').length;

  const winRate = executed.length > 0 ? (wins.length / executed.length) * 100 : 0;

  const plannedRRs = executed
    .map((r) => r.plannedRR)
    .filter((v): v is number => v !== null && Number.isFinite(v));
  const avgRiskReward =
    plannedRRs.length > 0
      ? Number((plannedRRs.reduce((s, v) => s + v, 0) / plannedRRs.length).toFixed(2))
      : 0;

  const expectancyR =
    executed.length > 0
      ? Number((executed.reduce((s, r) => s + r.rResult, 0) / executed.length).toFixed(3))
      : 0;

  const grossProfit = wins.reduce((s, r) => s + Math.max(0, r.simulatedPnl), 0);
  const grossLoss = losses.reduce((s, r) => s + Math.abs(Math.min(0, r.simulatedPnl)), 0);
  const profitFactor =
    grossLoss > 0 ? Number((grossProfit / grossLoss).toFixed(2)) : grossProfit > 0 ? 99.9 : 0;

  let runningPnl = 0;
  let peakPnl = 0;
  let maxDrawdownDollar = 0;
  let curConsecLosses = 0;
  let maxConsecutiveLosses = 0;

  for (const r of executed) {
    runningPnl += r.simulatedPnl;
    if (runningPnl > peakPnl) peakPnl = runningPnl;
    const dd = peakPnl - runningPnl;
    if (dd > maxDrawdownDollar) maxDrawdownDollar = dd;

    if (r.outcome === 'LOSS') {
      curConsecLosses += 1;
      if (curConsecLosses > maxConsecutiveLosses) maxConsecutiveLosses = curConsecLosses;
    } else {
      curConsecLosses = 0;
    }
  }

  return {
    totalQualifying: records.length,
    executedTrades: executed.length,
    wins: wins.length,
    losses: losses.length,
    missedCount,
    invalidatedCount,
    rejectedCount,
    winRate: Number(winRate.toFixed(1)),
    avgRiskReward,
    expectancyR,
    maxDrawdownDollar: Number(maxDrawdownDollar.toFixed(2)),
    profitFactor,
    maxConsecutiveLosses,
    netSimulatedPnl: Number(runningPnl.toFixed(2)),
  };
}

function emptySlice(): BacktestMetricsSlice {
  return {
    totalQualifying: 0,
    executedTrades: 0,
    wins: 0,
    losses: 0,
    missedCount: 0,
    invalidatedCount: 0,
    rejectedCount: 0,
    winRate: 0,
    avgRiskReward: 0,
    expectancyR: 0,
    maxDrawdownDollar: 0,
    profitFactor: 0,
    maxConsecutiveLosses: 0,
    netSimulatedPnl: 0,
  };
}

/**
 * Chronological Out-of-Sample ICT Backtester (Train 60% / Test 40%) with ZERO look-ahead bias.
 * At bar `i`, only candles strictly closed at or before `candles1m[i].epoch + 60` are visible.
 * Tracks every qualifying setup: Executed (WIN/LOSS), MISSED, INVALIDATED, and RISK_REJECTED.
 */
export function runIctHistoricalBacktest(params: {
  candles1m: OhlcCandle[];
  candles5m: OhlcCandle[];
  candles15m: OhlcCandle[];
  candlesByInterval?: Partial<Record<ChartInterval, OhlcCandle[]>>;
  ictConfig: IctConfig;
  turboConfig: TurboConfig;
}): BacktestSummary {
  const { candles1m, candles5m, candles15m, candlesByInterval, ictConfig, turboConfig } = params;

  const emptyAlignment: Record<
    HtfAlignmentStatus,
    { count: number; wins: number; winRate: number }
  > = {
    ALIGNED_BULLISH: { count: 0, wins: 0, winRate: 0 },
    ALIGNED_BEARISH: { count: 0, wins: 0, winRate: 0 },
    CONFLICTING: { count: 0, wins: 0, winRate: 0 },
    NEUTRAL: { count: 0, wins: 0, winRate: 0 },
  };

  const spread = Math.max(0, ictConfig.assumedSpreadPoints ?? 0.15);

  if (candles1m.length < 75) {
    return {
      totalBarsEvaluated: 0,
      totalSignalsFound: 0,
      enterUpCount: 0,
      enterDownCount: 0,
      waitCount: 0,
      wins: 0,
      losses: 0,
      missedCount: 0,
      invalidatedCount: 0,
      rejectedCount: 0,
      winRate: 0,
      avgRiskReward: 0,
      expectancyR: 0,
      maxDrawdownDollar: 0,
      profitFactor: 0,
      maxConsecutiveLosses: 0,
      netSimulatedPnl: 0,
      assumedSpreadPoints: spread,
      inSampleMetrics: emptySlice(),
      outOfSampleMetrics: emptySlice(),
      byDirection: {
        UP: { count: 0, wins: 0, winRate: 0, pnl: 0 },
        DOWN: { count: 0, wins: 0, winRate: 0, pnl: 0 },
      },
      byAlignment: emptyAlignment,
      byTimeframeCombo: {},
      bySetupType: {},
      byVolatility: {},
      rejectionBreakdown: {},
      trades: [],
    };
  }

  // Derive or take higher timeframes; all filtered strictly by close epoch inside the loop
  const base30m = candlesByInterval?.['30m'] ?? aggregateCandles(candles15m, '30m');
  const base1h = candlesByInterval?.['1h'] ?? aggregateCandles(candles15m, '1h');
  const base4h = candlesByInterval?.['4h'] ?? aggregateCandles(base1h, '4h');
  const base1d = candlesByInterval?.['1d'] ?? aggregateCandles(base4h, '1d');
  const base1w = candlesByInterval?.['1w'] ?? aggregateCandles(base1d, '1w');

  const records: BacktestTradeRecord[] = [];
  const durationBars = Math.max(3, Math.min(30, turboConfig.durationMinutes));
  const warmup = 60;
  const endBar = candles1m.length - durationBars - 1;
  const evalSpan = Math.max(1, endBar - warmup);
  const oosStartBar = warmup + Math.floor(evalSpan * 0.6); // Strictly chronological 60% In-Sample / 40% Out-of-Sample

  let waitCount = 0;
  let enterUpCount = 0;
  let enterDownCount = 0;
  let cooldownUntilBar = -1;

  for (let i = warmup; i < endBar; i++) {
    if (i <= cooldownUntilBar) continue;

    const barCloseEpoch = candles1m[i].epoch + 60;
    const split: 'IN_SAMPLE' | 'OUT_OF_SAMPLE' = i >= oosStartBar ? 'OUT_OF_SAMPLE' : 'IN_SAMPLE';

    const slice1m = candles1m.slice(Math.max(0, i - 220), i + 1);
    const slice5m = candles5m.filter((c) => c.epoch + 300 <= barCloseEpoch).slice(-140);
    const slice15m = candles15m.filter((c) => c.epoch + 900 <= barCloseEpoch).slice(-120);
    const slice30m = base30m.filter((c) => c.epoch + 1800 <= barCloseEpoch).slice(-100);
    const slice1h = base1h.filter((c) => c.epoch + 3600 <= barCloseEpoch).slice(-100);
    const slice4h = base4h.filter((c) => c.epoch + 14400 <= barCloseEpoch).slice(-80);
    const slice1d = base1d.filter((c) => c.epoch + 86400 <= barCloseEpoch).slice(-60);
    const slice1w = base1w.filter((c) => c.epoch + 604800 <= barCloseEpoch).slice(-40);

    const closedPrice = candles1m[i].close;

    const mtf = analyzeMultiTimeframeIct({
      candlesByInterval: {
        '1m': slice1m,
        '5m': slice5m,
        '15m': slice15m,
        '30m': slice30m,
        '1h': slice1h,
        '4h': slice4h,
        '1d': slice1d,
        '1w': slice1w,
      },
      livePrice: closedPrice,
      config: ictConfig,
      hasFormingTail: false,
    });

    const evalRes = evaluateMtfTradeDecision({
      connectionStatus: 'LIVE',
      isStale: false,
      mtf,
      livePrice: closedPrice,
      config: ictConfig,
      isCooldownActive: false,
    });

    const tf1m = mtf.byTimeframe['1m'];
    const volatilityRegime =
      tf1m.atr14 > 3.5 ? 'EXTREME' : tf1m.atr14 > 2.0 ? 'HIGH' : tf1m.atr14 < 0.8 ? 'LOW' : 'NORMAL';
    const htfAlignment: HtfAlignmentStatus =
      mtf.htfBias === 'BULLISH'
        ? 'ALIGNED_BULLISH'
        : mtf.htfBias === 'BEARISH'
          ? 'ALIGNED_BEARISH'
          : 'NEUTRAL';
    const tfCombo = `${mtf.htfBias}->${evalRes.entryZone?.label ?? 'LTF'}`;

    // Track risk-rejected setups that otherwise formed directional confluence
    if (
      evalRes.primaryDecision === 'NO TRADE' &&
      !evalRes.riskValidation.passed &&
      evalRes.confluenceScore >= 60 &&
      evalRes.direction !== 'NEUTRAL'
    ) {
      records.push({
        id: `bt-rej-${candles1m[i].epoch}`,
        entryCandleEpoch: candles1m[i + 1].epoch,
        split,
        decision: 'REJECTED',
        setupType: evalRes.setupLabel,
        timeframeCombo: tfCombo,
        entryPrice: closedPrice,
        invalidationLevel: evalRes.stopLoss ?? closedPrice,
        liquidityTarget: evalRes.target1,
        barrierPrice: evalRes.stopLoss ?? closedPrice,
        htfAlignment,
        volatilityRegime,
        confluenceScore: evalRes.confluenceScore,
        plannedRR: evalRes.riskRewardRatio,
        outcome: 'REJECTED',
        exitReason: 'RISK_REJECTED',
        rejectionReason: evalRes.riskValidation.rejectionReasons[0] ?? 'Risk check failed',
        simulatedPnl: 0,
        rResult: 0,
        barsHeld: 0,
      });
      cooldownUntilBar = i + 2;
      continue;
    }

    if (evalRes.primaryDecision !== 'ENTER' || !evalRes.tradePlan) {
      waitCount += 1;
      continue;
    }

    const plan = evalRes.tradePlan;
    const dirDecision: 'ENTER UP' | 'ENTER DOWN' = plan.direction === 'UP' ? 'ENTER UP' : 'ENTER DOWN';
    if (dirDecision === 'ENTER UP') enterUpCount += 1;
    else enterDownCount += 1;

    // Simulate realistic next-bar execution with spread modeling:
    // Entry must fill inside [entryZoneMin, entryZoneMax] or at next open if inside zone,
    // before hitting TP1 (MISSED) or SL (INVALIDATED).
    let filled = false;
    let fillPrice = candles1m[i + 1].open;
    let fillBar = i + 1;
    let preFillStatus: 'MISSED' | 'INVALIDATED' | null = null;

    const lookWindow = Math.min(endBar + durationBars, i + 4);
    for (let k = i + 1; k <= lookWindow; k++) {
      const fwd = candles1m[k];
      if (plan.direction === 'UP') {
        if (fwd.low <= plan.stopLoss) {
          preFillStatus = 'INVALIDATED';
          break;
        }
        if (fwd.low <= plan.entryZoneMax && fwd.high >= plan.entryZoneMin) {
          filled = true;
          fillPrice = Math.min(plan.entryZoneMax, Math.max(plan.entryZoneMin, fwd.open)) + spread;
          fillBar = k;
          break;
        }
        if (fwd.high >= plan.target1) {
          preFillStatus = 'MISSED';
          break;
        }
      } else {
        if (fwd.high >= plan.stopLoss) {
          preFillStatus = 'INVALIDATED';
          break;
        }
        if (fwd.high >= plan.entryZoneMin && fwd.low <= plan.entryZoneMax) {
          filled = true;
          fillPrice = Math.max(plan.entryZoneMin, Math.min(plan.entryZoneMax, fwd.open)) - spread;
          fillBar = k;
          break;
        }
        if (fwd.low <= plan.target1) {
          preFillStatus = 'MISSED';
          break;
        }
      }
    }

    if (!filled) {
      const status: BacktestSetupStatus = preFillStatus ?? 'MISSED';
      records.push({
        id: `bt-${status.toLowerCase()}-${candles1m[i].epoch}`,
        entryCandleEpoch: candles1m[i + 1].epoch,
        split,
        decision: status,
        setupType: evalRes.setupLabel,
        timeframeCombo: tfCombo,
        entryPrice: plan.preferredEntry,
        invalidationLevel: plan.stopLoss,
        liquidityTarget: plan.target1,
        barrierPrice: plan.stopLoss,
        htfAlignment,
        volatilityRegime,
        confluenceScore: evalRes.confluenceScore,
        plannedRR: plan.rrTarget1,
        outcome: status,
        exitReason: status === 'INVALIDATED' ? 'INVALIDATED_OR_LOSS' : 'ENTRY_MISSED',
        simulatedPnl: 0,
        rResult: 0,
        barsHeld: 0,
      });
      cooldownUntilBar = i + 3;
      continue;
    }

    // Track executed trade bar-by-bar from fillBar to fillBar + durationBars (conservative SL-first tie-break)
    let outcome: 'WIN' | 'LOSS' = 'LOSS';
    let exitReason: BacktestTradeRecord['exitReason'] = 'INVALIDATED_OR_LOSS';
    let barsHeld = 1;
    let rResult = -1;

    const riskPts = Math.max(
      0.1,
      plan.direction === 'UP' ? fillPrice - plan.stopLoss : plan.stopLoss - fillPrice,
    );
    const maxHorizon = Math.min(candles1m.length - 1, fillBar + Math.max(durationBars, 12));

    let resolved = false;
    for (let k = fillBar; k <= maxHorizon; k++) {
      const fwd = candles1m[k];
      barsHeld = k - fillBar + 1;
      if (plan.direction === 'UP') {
        if (fwd.low <= plan.stopLoss) {
          outcome = 'LOSS';
          exitReason = 'BARRIER_TOUCHED';
          rResult = -1;
          resolved = true;
          break;
        }
        if (fwd.high >= plan.target1) {
          outcome = 'WIN';
          exitReason = 'TARGET_OR_EXPIRY_PROFIT';
          rResult = Number(((plan.target1 - fillPrice) / riskPts).toFixed(2));
          resolved = true;
          break;
        }
      } else {
        if (fwd.high >= plan.stopLoss) {
          outcome = 'LOSS';
          exitReason = 'BARRIER_TOUCHED';
          rResult = -1;
          resolved = true;
          break;
        }
        if (fwd.low <= plan.target1) {
          outcome = 'WIN';
          exitReason = 'TARGET_OR_EXPIRY_PROFIT';
          rResult = Number(((fillPrice - plan.target1) / riskPts).toFixed(2));
          resolved = true;
          break;
        }
      }
    }

    if (!resolved) {
      const exitClose = candles1m[maxHorizon].close;
      const netPts = plan.direction === 'UP' ? exitClose - fillPrice : fillPrice - exitClose;
      rResult = Number((netPts / riskPts).toFixed(2));
      outcome = netPts > 0 ? 'WIN' : 'LOSS';
      exitReason = outcome === 'WIN' ? 'TARGET_OR_EXPIRY_PROFIT' : 'INVALIDATED_OR_LOSS';
    }

    const simulatedPnl = Number((turboConfig.stake * rResult).toFixed(2));

    records.push({
      id: `bt-${candles1m[i].epoch}`,
      entryCandleEpoch: candles1m[fillBar].epoch,
      split,
      decision: dirDecision,
      setupType: evalRes.setupLabel,
      timeframeCombo: tfCombo,
      entryPrice: Number(fillPrice.toFixed(2)),
      invalidationLevel: plan.stopLoss,
      liquidityTarget: plan.target1,
      barrierPrice: plan.stopLoss,
      htfAlignment,
      volatilityRegime,
      confluenceScore: evalRes.confluenceScore,
      plannedRR: plan.rrTarget1,
      outcome,
      exitReason,
      simulatedPnl,
      rResult,
      barsHeld,
    });

    cooldownUntilBar = fillBar + Math.min(durationBars, 6);
  }

  const inSampleMetrics = computeMetricsSlice(records.filter((r) => r.split === 'IN_SAMPLE'));
  const outOfSampleMetrics = computeMetricsSlice(records.filter((r) => r.split === 'OUT_OF_SAMPLE'));
  const combined = computeMetricsSlice(records);

  const executed = records.filter((r) => r.outcome === 'WIN' || r.outcome === 'LOSS');
  const upTrades = executed.filter((t) => t.decision === 'ENTER UP');
  const downTrades = executed.filter((t) => t.decision === 'ENTER DOWN');

  const byAlignment = { ...emptyAlignment };
  const byTimeframeCombo: Record<string, { count: number; wins: number; winRate: number; pnl: number }> = {};
  const bySetupType: Record<string, { count: number; wins: number; winRate: number; pnl: number }> = {};
  const byVolatility: Record<string, { count: number; wins: number; winRate: number }> = {};
  const rejectionBreakdown: Record<string, number> = {};

  for (const r of records) {
    if (r.outcome === 'REJECTED') {
      const reason = r.rejectionReason ?? 'Risk check failed';
      rejectionBreakdown[reason] = (rejectionBreakdown[reason] ?? 0) + 1;
    }
  }

  for (const t of executed) {
    const slot = byAlignment[t.htfAlignment];
    slot.count += 1;
    if (t.outcome === 'WIN') slot.wins += 1;

    if (!byVolatility[t.volatilityRegime]) {
      byVolatility[t.volatilityRegime] = { count: 0, wins: 0, winRate: 0 };
    }
    byVolatility[t.volatilityRegime].count += 1;
    if (t.outcome === 'WIN') byVolatility[t.volatilityRegime].wins += 1;

    if (!byTimeframeCombo[t.timeframeCombo]) {
      byTimeframeCombo[t.timeframeCombo] = { count: 0, wins: 0, winRate: 0, pnl: 0 };
    }
    byTimeframeCombo[t.timeframeCombo].count += 1;
    if (t.outcome === 'WIN') byTimeframeCombo[t.timeframeCombo].wins += 1;
    byTimeframeCombo[t.timeframeCombo].pnl = Number(
      (byTimeframeCombo[t.timeframeCombo].pnl + t.simulatedPnl).toFixed(2),
    );

    if (!bySetupType[t.setupType]) {
      bySetupType[t.setupType] = { count: 0, wins: 0, winRate: 0, pnl: 0 };
    }
    bySetupType[t.setupType].count += 1;
    if (t.outcome === 'WIN') bySetupType[t.setupType].wins += 1;
    bySetupType[t.setupType].pnl = Number((bySetupType[t.setupType].pnl + t.simulatedPnl).toFixed(2));
  }

  (Object.keys(byAlignment) as HtfAlignmentStatus[]).forEach((k) => {
    const s = byAlignment[k];
    s.winRate = s.count > 0 ? (s.wins / s.count) * 100 : 0;
  });
  Object.values(byVolatility).forEach((s) => {
    s.winRate = s.count > 0 ? (s.wins / s.count) * 100 : 0;
  });
  Object.values(byTimeframeCombo).forEach((s) => {
    s.winRate = s.count > 0 ? (s.wins / s.count) * 100 : 0;
  });
  Object.values(bySetupType).forEach((s) => {
    s.winRate = s.count > 0 ? (s.wins / s.count) * 100 : 0;
  });

  return {
    totalBarsEvaluated: Math.max(0, endBar - warmup),
    totalSignalsFound: combined.executedTrades,
    enterUpCount,
    enterDownCount,
    waitCount,
    wins: combined.wins,
    losses: combined.losses,
    missedCount: combined.missedCount,
    invalidatedCount: combined.invalidatedCount,
    rejectedCount: combined.rejectedCount,
    winRate: combined.winRate,
    avgRiskReward: combined.avgRiskReward,
    expectancyR: combined.expectancyR,
    maxDrawdownDollar: combined.maxDrawdownDollar,
    profitFactor: combined.profitFactor,
    maxConsecutiveLosses: combined.maxConsecutiveLosses,
    netSimulatedPnl: combined.netSimulatedPnl,
    assumedSpreadPoints: spread,
    inSampleMetrics,
    outOfSampleMetrics,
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
    byTimeframeCombo,
    bySetupType,
    byVolatility,
    rejectionBreakdown,
    trades: records.slice().reverse(),
  };
}
