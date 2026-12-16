import { ALL_CHART_INTERVALS } from './candleAggregator';
import { evaluateFrozenOte } from './fibonacciOte';
import { analyzeHtfBias, COORDINATED_TIMEFRAME_ROLES } from './htfBiasEngine';
import { analyzeTimeframePatterns } from './ictPatterns';
import { validateTradeRisk } from './riskValidator';
import type {
  ConfluenceCategoryScore,
  ConfluenceScoreBreakdown,
  ExactTradePlan,
  FibonacciOteSetup,
  HtfBias,
  IctConfig,
  IctDecision,
  IctReferenceLevels,
  MtfChecklistItem,
  MtfIctSnapshot,
  MtfSignalEvaluation,
  MtfTimeframeRow,
  PrimaryTradeDecision,
  TimeframePatternSnapshot,
  TopDownStepStatus,
} from '../types/ict';
import type { ChartInterval, ConnectionStatus, OhlcCandle } from '../types/trading';

const TIMEFRAME_LABELS: Record<ChartInterval, string> = {
  '1w': 'Weekly (1W)',
  '1d': 'Daily (1D)',
  '4h': '4-Hour (4H)',
  '1h': '1-Hour (1H)',
  '30m': '30-Min (30M)',
  '15m': '15-Min (15M)',
  '5m': '5-Min (5M)',
  '1m': '1-Min (1M)',
};

const TOP_DOWN_ORDER: ChartInterval[] = ['1w', '1d', '4h', '1h', '30m', '15m', '5m', '1m'];

function getClosedLast(candles: OhlcCandle[], hasFormingTail: boolean): OhlcCandle | null {
  if (hasFormingTail) {
    return candles.length >= 2 ? candles[candles.length - 2] : null;
  }
  return candles.length >= 1 ? candles[candles.length - 1] : null;
}

export function analyzeMultiTimeframeIct(params: {
  candlesByInterval: Record<ChartInterval, OhlcCandle[]>;
  livePrice: number | null;
  config: IctConfig;
  hasFormingTail?: boolean;
}): MtfIctSnapshot {
  const { candlesByInterval, livePrice, config, hasFormingTail = true } = params;

  const byTimeframe = {} as Record<ChartInterval, TimeframePatternSnapshot>;
  for (const tf of ALL_CHART_INTERVALS) {
    byTimeframe[tf] = analyzeTimeframePatterns({
      timeframe: tf,
      candles: candlesByInterval[tf] ?? [],
      livePrice,
      config,
      hasFormingTail,
    });
  }

  // Reference Levels (PDH/PDL, PWH/PWL, Prev 1m/5m/15m/1h/4h, UTC session H/L)
  const prev1m = getClosedLast(candlesByInterval['1m'] ?? [], hasFormingTail);
  const prev5m = getClosedLast(candlesByInterval['5m'] ?? [], hasFormingTail);
  const prev15m = getClosedLast(candlesByInterval['15m'] ?? [], hasFormingTail);
  const prev1h = getClosedLast(candlesByInterval['1h'] ?? [], hasFormingTail);
  const prev4h = getClosedLast(candlesByInterval['4h'] ?? [], hasFormingTail);
  const prev1d = getClosedLast(candlesByInterval['1d'] ?? [], hasFormingTail);
  const prev1w = getClosedLast(candlesByInterval['1w'] ?? [], hasFormingTail);

  let utcSessionHigh: number | null = null;
  let utcSessionLow: number | null = null;
  let utcSessionLabel = 'UTC 4h Window (Reference Only)';
  if (prev1m) {
    const windowSec = 4 * 3600;
    const windowStart = Math.floor(prev1m.epoch / windowSec) * windowSec;
    const sessionBars = (candlesByInterval['1m'] ?? []).filter((c) => c.epoch >= windowStart);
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
    prev1hHigh: prev1h?.high ?? null,
    prev1hLow: prev1h?.low ?? null,
    prev4hHigh: prev4h?.high ?? null,
    prev4hLow: prev4h?.low ?? null,
    pdh: prev1d?.high ?? null,
    pdl: prev1d?.low ?? null,
    pwh: prev1w?.high ?? null,
    pwl: prev1w?.low ?? null,
    utcSessionHigh,
    utcSessionLow,
    utcSessionLabel,
  };

  // Dedicated Higher-Timeframe Directional Bias Engine (1W, 1D, 4H, 1H)
  const htfAnalysis = analyzeHtfBias({
    byTimeframe,
    referenceLevels,
    livePrice,
  });
  const htfBias = htfAnalysis.dominantBias;
  const htfBiasSummary = htfAnalysis.summary;

  // LTF Entry Bias from 5m & 1m
  const b5 = byTimeframe['5m'].bias;
  const b1 = byTimeframe['1m'].bias;
  const ltfEntryBias: HtfBias =
    b5 !== 'NEUTRAL' && b1 === b5
      ? b5
      : b5 !== 'NEUTRAL' && b1 === 'NEUTRAL'
        ? b5
        : b1 !== 'NEUTRAL' && b5 === 'NEUTRAL'
          ? b1
          : 'NEUTRAL';

  const primaryDirection: HtfBias = htfBias !== 'NEUTRAL' ? htfBias : ltfEntryBias;

  const matrix: MtfTimeframeRow[] = TOP_DOWN_ORDER.map((tf) => {
    const snap = byTimeframe[tf];
    let supportsPrimaryIdea: MtfTimeframeRow['supportsPrimaryIdea'] = 'NEUTRAL';
    let supportConflictNote = 'Insufficient closed bars or ranging.';

    if (snap.closedCount >= 12) {
      if (primaryDirection === 'NEUTRAL') {
        supportsPrimaryIdea = 'NEUTRAL';
        supportConflictNote =
          snap.bias === 'NEUTRAL' ? 'Neutral range' : `Leans ${snap.bias} while HTF neutral`;
      } else if (snap.bias === primaryDirection) {
        supportsPrimaryIdea = 'SUPPORTS';
        supportConflictNote = `Aligned ${snap.bias} (${snap.trendStructure})`;
      } else if (snap.bias === 'NEUTRAL') {
        supportsPrimaryIdea = 'NEUTRAL';
        supportConflictNote = `Neutral / retracing — does not oppose ${primaryDirection}`;
      } else {
        supportsPrimaryIdea = 'CONFLICTS';
        supportConflictNote =
          tf === '1h' || tf === '4h' || tf === '15m'
            ? `Pullback / counter-trend (${snap.bias}) vs primary ${primaryDirection}`
            : `Conflicts: ${tf.toUpperCase()} is ${snap.bias} vs primary ${primaryDirection}`;
      }
    }

    return {
      timeframe: tf,
      label: TIMEFRAME_LABELS[tf],
      role: COORDINATED_TIMEFRAME_ROLES[tf],
      candleCount: snap.totalCandles,
      closedCount: snap.closedCount,
      bias: snap.bias,
      trendStructure: snap.trendStructure,
      dealingZone: snap.dealingRange?.currentZone ?? 'UNAVAILABLE',
      nearestBsl: snap.bslLevels[0] ?? null,
      nearestSsl: snap.sslLevels[0] ?? null,
      activeFvgCount: snap.fvgs.filter((f) => f.status !== 'FILLED').length,
      activeObCount: snap.orderBlocks.filter((o) => o.status !== 'INVALIDATED').length,
      activeIfvgCount: snap.inverseFvgs.filter((i) => i.status === 'ACTIVE').length,
      activeCisdCount: snap.cisds.filter((c) => c.status !== 'INVALIDATED').length,
      confluenceCount: snap.fvgObConfluences.filter((c) => c.status !== 'INVALIDATED').length,
      supportsPrimaryIdea,
      supportConflictNote,
    };
  });

  // Pick primary Fibonacci OTE from 1h, 15m, 5m, 30m, or 1m matching primary bias
  const oteCandidates = [
    byTimeframe['1h'].fibOte,
    byTimeframe['15m'].fibOte,
    byTimeframe['5m'].fibOte,
    byTimeframe['30m'].fibOte,
    byTimeframe['1m'].fibOte,
  ].filter((x): x is FibonacciOteSetup => Boolean(x));

  const primaryFibOte =
    oteCandidates.find((c) => c.direction === primaryDirection && c.priceInOte) ??
    oteCandidates.find((c) => c.direction === primaryDirection) ??
    oteCandidates[0] ??
    null;

  const allActiveFvgs = TOP_DOWN_ORDER.flatMap((tf) =>
    byTimeframe[tf].fvgs.filter((f) => f.status !== 'FILLED'),
  );
  const allInverseFvgs = TOP_DOWN_ORDER.flatMap((tf) =>
    byTimeframe[tf].inverseFvgs.filter((i) => i.status === 'ACTIVE'),
  );
  const allOrderBlocks = TOP_DOWN_ORDER.flatMap((tf) => [
    ...byTimeframe[tf].orderBlocks.filter((o) => o.status !== 'INVALIDATED'),
    ...byTimeframe[tf].breakerBlocks.filter((o) => o.status !== 'INVALIDATED'),
    ...byTimeframe[tf].mitigationBlocks.filter((o) => o.status !== 'INVALIDATED'),
  ]);
  const allConfluences = TOP_DOWN_ORDER.flatMap((tf) =>
    byTimeframe[tf].fvgObConfluences.filter((c) => c.status !== 'INVALIDATED'),
  ).sort((a, b) => b.createdEpoch - a.createdEpoch);
  const allCisds = TOP_DOWN_ORDER.flatMap((tf) => byTimeframe[tf].cisds).sort(
    (a, b) => b.epoch - a.epoch,
  );
  const allSweeps = TOP_DOWN_ORDER.flatMap((tf) => byTimeframe[tf].sweeps).sort(
    (a, b) => b.epoch - a.epoch,
  );
  const allStructureShifts = TOP_DOWN_ORDER.flatMap((tf) => byTimeframe[tf].structureShifts).sort(
    (a, b) => b.epoch - a.epoch,
  );

  const alignedCount = matrix.filter((r) => r.supportsPrimaryIdea === 'SUPPORTS').length;
  const conflictCount = matrix.filter((r) => r.supportsPrimaryIdea === 'CONFLICTS').length;
  const alignmentSummary =
    primaryDirection === 'NEUTRAL'
      ? 'Higher timeframes are mixed/neutral.'
      : `${alignedCount}/${matrix.length} timeframes support ${primaryDirection} (${conflictCount} counter-trend/retracing).`;

  return {
    analyzedAtMs: Date.now(),
    byTimeframe,
    matrix,
    htfBias,
    htfBiasSummary,
    htfAnalysis,
    ltfEntryBias,
    alignmentSummary,
    referenceLevels,
    primaryFibOte,
    allActiveFvgs,
    allInverseFvgs,
    allOrderBlocks,
    allConfluences,
    allCisds,
    allSweeps,
    allStructureShifts,
  };
}

function getTierLabel(score: number): ConfluenceScoreBreakdown['tierLabel'] {
  if (score >= 85) return 'High Confluence';
  if (score >= 75) return 'Qualified Setup';
  if (score >= 60) return 'WAIT';
  return 'NO TRADE';
}

/**
 * Top-Down Institutional Entry Engine:
 * - Searches ONLY for entries consistent with the dominant HTF narrative (1W/1D/4H/1H).
 * - Validates 15M setup refinement -> 5M sweep & displacement -> 1M MSS/CISD -> FVG/OB/OTE retracement.
 * - Computes exact structural Entry Min/Max/Preferred, SL, TP1/TP2/TP3, Risk/Reward at both ends of entry zone.
 * - Enforces Hard Risk Validation completely separate from Confluence Score (0-100).
 * - Returns explicit ENTER / WAIT / NO TRADE decision with reasoning.
 */
export function evaluateMtfTradeDecision(params: {
  connectionStatus: ConnectionStatus;
  isStale: boolean;
  mtf: MtfIctSnapshot;
  livePrice: number | null;
  config: IctConfig;
  isCooldownActive: boolean;
  frozenOteAnchor?: FibonacciOteSetup | null;
}): MtfSignalEvaluation {
  const {
    connectionStatus,
    isStale,
    mtf,
    livePrice,
    config,
    isCooldownActive,
    frozenOteAnchor,
  } = params;

  const tf1m = mtf.byTimeframe['1m'];
  const tf5m = mtf.byTimeframe['5m'];
  const tf15m = mtf.byTimeframe['15m'];
  const tf1h = mtf.byTimeframe['1h'];
  const tf4h = mtf.byTimeframe['4h'];
  const tf1d = mtf.byTimeframe['1d'];
  const tf1w = mtf.byTimeframe['1w'];

  const spot = livePrice ?? null;
  const feedHealthy =
    connectionStatus === 'LIVE' && !isStale && spot !== null && tf1m.closedCount >= 30;

  // Top-Down Narrative Rule: Dominant direction comes strictly from HTF (1W/1D/4H/1H) unless HTF alignment filter is explicitly relaxed
  const htfDominant = mtf.htfAnalysis.dominantBias;
  const candidateDir: 'BULLISH' | 'BEARISH' =
    htfDominant !== 'NEUTRAL'
      ? htfDominant
      : !config.requireHtfAlignment && tf15m.bias !== 'NEUTRAL'
        ? tf15m.bias
        : !config.requireHtfAlignment && tf5m.bias !== 'NEUTRAL'
          ? tf5m.bias
          : !config.requireHtfAlignment && tf1m.bias !== 'NEUTRAL'
            ? tf1m.bias
            : 'BULLISH';

  const hasValidHtfNarrative =
    htfDominant !== 'NEUTRAL' || !config.requireHtfAlignment;

  const isBull = candidateDir === 'BULLISH';
  const dirLabel: 'UP' | 'DOWN' = isBull ? 'UP' : 'DOWN';

  // Active Fib OTE (freeze during active retracement/setup)
  const activeFibOte: FibonacciOteSetup | null =
    frozenOteAnchor && frozenOteAnchor.direction === candidateDir
      ? evaluateFrozenOte(frozenOteAnchor, spot)
      : mtf.primaryFibOte && mtf.primaryFibOte.direction === candidateDir
        ? mtf.primaryFibOte
        : [tf1h.fibOte, tf15m.fibOte, tf5m.fibOte, tf1m.fibOte].find(
            (x) => x && x.direction === candidateDir,
          ) ?? null;

  // 1. HTF Context & Non-Contradiction (allows healthy 4H/1H retracements inside 1W/1D trend)
  const htfAlignedCount = (['1w', '1d', '4h', '1h'] as const).filter(
    (tf) => mtf.byTimeframe[tf].closedCount >= 12 && mtf.byTimeframe[tf].bias === candidateDir,
  ).length;
  const htfContextMet = hasValidHtfNarrative && (htfAlignedCount >= 1 || !config.requireHtfAlignment);

  // 2. Premium / Discount Context (1D / 4H / 1H)
  const dr4h = tf4h.dealingRange;
  const dr1h = tf1h.dealingRange;
  const dr1d = tf1d.dealingRange;
  const pdRef = dr4h ?? dr1h ?? dr1d;
  const pdZoneFavorable = pdRef
    ? isBull
      ? pdRef.currentZone === 'DISCOUNT' || pdRef.currentZone === 'EQUILIBRIUM'
      : pdRef.currentZone === 'PREMIUM' || pdRef.currentZone === 'EQUILIBRIUM'
    : true;
  const pdZone4h1hMet =
    !config.requirePremiumDiscountFilter ||
    (isBull
      ? (dr4h ? dr4h.currentZone !== 'PREMIUM' : true) &&
        (dr1h ? dr1h.currentZone !== 'PREMIUM' : true)
      : (dr4h ? dr4h.currentZone !== 'DISCOUNT' : true) &&
        (dr1h ? dr1h.currentZone !== 'DISCOUNT' : true));

  // 3. 15M Setup Refinement (POI or structure supporting HTF idea)
  const fvg15m = tf15m.fvgs.find((f) => f.direction === candidateDir && f.status !== 'FILLED');
  const ob15m = tf15m.orderBlocks.find(
    (o) => o.direction === candidateDir && o.status !== 'INVALIDATED',
  );
  const conf15m = tf15m.fvgObConfluences.find(
    (c) => c.direction === candidateDir && c.status !== 'INVALIDATED',
  );
  const m15Refined = Boolean(
    tf15m.bias === candidateDir || fvg15m || ob15m || conf15m || tf15m.fibOte?.direction === candidateDir,
  );

  // 4. Liquidity Sweep (5M preferred for top-down, or 1M/15M in valid variations)
  const sweep5m = tf5m.sweeps
    .filter((s) => s.direction === candidateDir)
    .sort((a, b) => b.epoch - a.epoch)[0];
  const matchingSweeps = [...tf5m.sweeps, ...tf1m.sweeps, ...tf15m.sweeps].filter(
    (s) => s.direction === candidateDir,
  );
  const latestSweep = matchingSweeps.sort((a, b) => b.epoch - a.epoch)[0] ?? null;
  const sweepMet = !config.requireLiquiditySweep || Boolean(latestSweep);

  // 5. Displacement Confirmation (5M/1M/15M)
  const disp5m = tf5m.displacements
    .filter((d) => d.direction === candidateDir)
    .sort((a, b) => b.epoch - a.epoch)[0];
  const matchingDisp = [...tf5m.displacements, ...tf1m.displacements, ...tf15m.displacements].filter(
    (d) => d.direction === candidateDir,
  );
  const latestDisp = matchingDisp.sort((a, b) => b.epoch - a.epoch)[0] ?? null;
  const dispMet = !config.requireDisplacement || Boolean(latestDisp);

  // 6. 1M / 5M MSS, CHOCH, or CISD (strictly closed-candle confirmed)
  const matchingShifts = [...tf1m.structureShifts, ...tf5m.structureShifts].filter(
    (sh) =>
      sh.direction === candidateDir &&
      (sh.kind === 'MSS' || sh.kind === 'CHOCH') &&
      sh.confirmed !== 'PROVISIONAL',
  );
  const latestShift = matchingShifts.sort((a, b) => b.epoch - a.epoch)[0] ?? null;
  const matchingCisds = [...tf1m.cisds, ...tf5m.cisds].filter(
    (c) =>
      c.direction === candidateDir &&
      c.status !== 'INVALIDATED' &&
      c.confirmed === 'CONFIRMED',
  );
  const latestCisd = matchingCisds.sort((a, b) => b.epoch - a.epoch)[0] ?? null;
  const hasConfirmedMssOrCisd = Boolean(latestShift || latestCisd);
  const mssMet = !config.requireMssOrChoch || hasConfirmedMssOrCisd;

  // 7. Entry POI Selection (1M/5M/15M — prefer FVG+OB Confluence -> OTE+FVG Overlap -> FVG -> OB -> IFVG -> Fib OTE)
  const candidateConfluences = [...tf1m.fvgObConfluences, ...tf5m.fvgObConfluences, ...tf15m.fvgObConfluences]
    .filter((c) => c.direction === candidateDir && c.status !== 'INVALIDATED')
    .sort((a, b) => b.createdEpoch - a.createdEpoch);
  const candidateFvgs = [...tf1m.fvgs, ...tf5m.fvgs, ...tf15m.fvgs]
    .filter((f) => f.direction === candidateDir && f.status !== 'FILLED')
    .sort((a, b) => b.createdEpoch - a.createdEpoch);
  const candidateObs = [...tf1m.orderBlocks, ...tf5m.orderBlocks, ...tf15m.orderBlocks]
    .filter((o) => o.direction === candidateDir && o.status !== 'INVALIDATED')
    .sort((a, b) => b.createdEpoch - a.createdEpoch);
  const candidateIfvgs = [...tf1m.inverseFvgs, ...tf5m.inverseFvgs]
    .filter((i) => i.direction === candidateDir && i.status === 'ACTIVE')
    .sort((a, b) => b.invertedEpoch - a.invertedEpoch);

  const primaryConf = candidateConfluences[0] ?? null;
  const primaryFvg = candidateFvgs[0] ?? null;
  const primaryOb = candidateObs[0] ?? null;
  const primaryIfvg = candidateIfvgs[0] ?? null;
  const poiMet =
    !config.requireFvg || Boolean(primaryConf || primaryFvg || primaryOb || primaryIfvg);

  // Entry zone construction (no distorting rounding!)
  const overlapLow =
    activeFibOte && primaryFvg ? Math.max(activeFibOte.oteLow, primaryFvg.low) : null;
  const overlapHigh =
    activeFibOte && primaryFvg ? Math.min(activeFibOte.oteHigh, primaryFvg.high) : null;
  const hasRealOverlap =
    overlapLow !== null && overlapHigh !== null && overlapLow < overlapHigh;

  const entryZone = primaryConf
    ? {
        low: primaryConf.low,
        high: primaryConf.high,
        midpoint: primaryConf.midpoint,
        label: 'FVG + OB Confluence',
      }
    : hasRealOverlap
      ? {
          low: overlapLow!,
          high: overlapHigh!,
          midpoint: (overlapLow! + overlapHigh!) / 2,
          label: 'OTE + FVG Overlap',
        }
      : primaryFvg
        ? {
            low: primaryFvg.low,
            high: primaryFvg.high,
            midpoint: primaryFvg.midpoint,
            label: `${(primaryFvg.timeframe ?? '1m').toUpperCase()} FVG POI`,
          }
        : primaryOb
          ? {
              low: primaryOb.low,
              high: primaryOb.high,
              midpoint: primaryOb.midpoint,
              label: `${primaryOb.timeframe.toUpperCase()} Order Block POI`,
            }
          : primaryIfvg
            ? {
                low: primaryIfvg.low,
                high: primaryIfvg.high,
                midpoint: primaryIfvg.midpoint,
                label: `${primaryIfvg.timeframe.toUpperCase()} Inverse FVG POI`,
              }
            : activeFibOte
              ? {
                  low: activeFibOte.oteLow,
                  high: activeFibOte.oteHigh,
                  midpoint: activeFibOte.oteMidpoint705,
                  label: `${activeFibOte.timeframe.toUpperCase()} Fib OTE (0.62–0.79)`,
                }
              : null;

  const tol = (tf1m.atr14 || 1) * 0.25;
  const priceInZone = Boolean(
    spot !== null &&
      entryZone &&
      spot >= entryZone.low - tol &&
      spot <= entryZone.high + tol,
  );
  const oteZoneMet =
    !config.requireOteZoneForMtf || Boolean(activeFibOte && activeFibOte.priceInOte);
  const retracementMet = !config.requireRetracementIntoEntry || priceInZone;

  // 8. LTF Execution Alignment
  const ltfConfirmed =
    tf1m.bias === candidateDir ||
    (tf5m.bias === candidateDir && hasConfirmedMssOrCisd) ||
    hasConfirmedMssOrCisd;

  // 9. Exact Structural Stop Loss, Target Ladder (TP1, TP2, TP3) & Risk/Reward Math
  const spreadBuffer = Math.max(0.02, config.assumedSpreadPoints ?? 0.15);

  // Structural invalidation MUST come from this setup's structural sweep low/high, OB, or FVG — never borrowed arbitrarily
  const rawStructuralInv = isBull
    ? latestSweep && entryZone && latestSweep.extremePrice < entryZone.low
      ? latestSweep.extremePrice
      : primaryOb && entryZone && primaryOb.low <= entryZone.low
        ? primaryOb.low
        : activeFibOte && entryZone && activeFibOte.swingStartPrice < entryZone.low
          ? activeFibOte.swingStartPrice
          : entryZone
            ? entryZone.low - (tf1m.atr14 || 1) * 0.5
            : null
    : latestSweep && entryZone && latestSweep.extremePrice > entryZone.high
      ? latestSweep.extremePrice
      : primaryOb && entryZone && primaryOb.high >= entryZone.high
        ? primaryOb.high
        : activeFibOte && entryZone && activeFibOte.swingStartPrice > entryZone.high
          ? activeFibOte.swingStartPrice
          : entryZone
            ? entryZone.high + (tf1m.atr14 || 1) * 0.5
            : null;

  const stopLoss =
    rawStructuralInv !== null
      ? isBull
        ? rawStructuralInv - spreadBuffer
        : rawStructuralInv + spreadBuffer
      : null;

  // Ordered Opposing Liquidity Targets beyond the entry zone
  const minBullTp = entryZone ? entryZone.high + spreadBuffer : spot ?? 0;
  const maxBearTp = entryZone ? entryZone.low - spreadBuffer : spot ?? 0;

  const bslTargets = Array.from(
    new Set([
      ...tf1m.bslLevels,
      ...tf5m.bslLevels,
      ...tf15m.bslLevels,
      ...tf1h.bslLevels,
      ...tf4h.bslLevels,
      ...(mtf.referenceLevels.pdh ? [mtf.referenceLevels.pdh] : []),
      ...(mtf.referenceLevels.pwh ? [mtf.referenceLevels.pwh] : []),
      ...(activeFibOte && activeFibOte.direction === 'BULLISH' ? [activeFibOte.swingEndPrice] : []),
    ]),
  )
    .filter((p) => Number.isFinite(p) && p > minBullTp)
    .sort((a, b) => a - b);

  const sslTargets = Array.from(
    new Set([
      ...tf1m.sslLevels,
      ...tf5m.sslLevels,
      ...tf15m.sslLevels,
      ...tf1h.sslLevels,
      ...tf4h.sslLevels,
      ...(mtf.referenceLevels.pdl ? [mtf.referenceLevels.pdl] : []),
      ...(mtf.referenceLevels.pwl ? [mtf.referenceLevels.pwl] : []),
      ...(activeFibOte && activeFibOte.direction === 'BEARISH' ? [activeFibOte.swingEndPrice] : []),
    ]),
  )
    .filter((p) => Number.isFinite(p) && p < maxBearTp)
    .sort((a, b) => b - a);

  const target1 = isBull ? bslTargets[0] ?? null : sslTargets[0] ?? null;
  const target2 = isBull ? bslTargets[1] ?? null : sslTargets[1] ?? null;
  const target3 = isBull ? bslTargets[2] ?? null : sslTargets[2] ?? null;

  // Preferred entry lies cleanly inside [entryZone.low, entryZone.high]
  let preferredEntry: number | null = null;
  if (entryZone) {
    preferredEntry =
      activeFibOte &&
      activeFibOte.oteMidpoint705 >= entryZone.low &&
      activeFibOte.oteMidpoint705 <= entryZone.high
        ? activeFibOte.oteMidpoint705
        : entryZone.midpoint;
  }

  // Exact expiry epoch (e.g. maxSetupAgeBars * 60s beyond latest closed 1m bar)
  const latest1mEpoch =
    tf1m.swings[tf1m.swings.length - 1]?.epoch ??
    (latestShift?.epoch ?? Math.floor(Date.now() / 1000));
  const expiryEpoch = latest1mEpoch + config.maxSetupAgeBars * 60;
  const signalExpiry = `Expires if TP1 (${target1 !== null ? target1.toFixed(2) : '—'}) is hit before retracement or after ${config.maxSetupAgeBars} closed 1m bars.`;

  const invalidationConditions: string[] = [];
  if (rawStructuralInv !== null && stopLoss !== null) {
    invalidationConditions.push(
      isBull
        ? `1m or 5m candle closes below structural invalidation ${rawStructuralInv.toFixed(2)} (SL ${stopLoss.toFixed(2)}).`
        : `1m or 5m candle closes above structural invalidation ${rawStructuralInv.toFixed(2)} (SL ${stopLoss.toFixed(2)}).`,
    );
  }
  if (primaryFvg?.invalidationCondition) invalidationConditions.push(primaryFvg.invalidationCondition);
  if (latestShift?.invalidationCondition) invalidationConditions.push(latestShift.invalidationCondition);
  if (latestCisd?.invalidationCondition) invalidationConditions.push(latestCisd.invalidationCondition);
  invalidationConditions.push('HTF 1D/4H/1H directional narrative flips or live feed turns stale.');

  let tradePlan: ExactTradePlan | null = null;
  if (entryZone && preferredEntry !== null && rawStructuralInv !== null && stopLoss !== null && target1 !== null) {
    // Directional distances: invalid stop/target placement must never look profitable
    // merely because absolute values were used.
    const riskPoints = isBull ? preferredEntry - stopLoss : stopLoss - preferredEntry;
    const rewardPoints1 = isBull ? target1 - preferredEntry : preferredEntry - target1;
    const rewardPoints2 = target2 !== null
      ? (isBull ? target2 - preferredEntry : preferredEntry - target2)
      : null;
    const rewardPoints3 = target3 !== null
      ? (isBull ? target3 - preferredEntry : preferredEntry - target3)
      : null;

    const rrTarget1 = riskPoints > 0 && rewardPoints1 > 0 ? rewardPoints1 / riskPoints : 0;
    const rrTarget2 = riskPoints > 0 && rewardPoints2 !== null && rewardPoints2 > 0 ? rewardPoints2 / riskPoints : null;
    const rrTarget3 = riskPoints > 0 && rewardPoints3 !== null && rewardPoints3 > 0 ? rewardPoints3 / riskPoints : null;

    const riskAtMin = Math.abs(entryZone.low - stopLoss);
    const rewardAtMin = Math.abs(target1 - entryZone.low);
    const riskAtMax = Math.abs(entryZone.high - stopLoss);
    const rewardAtMax = Math.abs(target1 - entryZone.high);

    const rrAtZoneMin = riskAtMin > 0 ? rewardAtMin / riskAtMin : 0;
    const rrAtZoneMax = riskAtMax > 0 ? rewardAtMax / riskAtMax : 0;

    tradePlan = {
      direction: dirLabel,
      entryZoneMin: entryZone.low,
      entryZoneMax: entryZone.high,
      preferredEntry,
      structuralInvalidationLevel: rawStructuralInv,
      stopLoss,
      target1,
      target2,
      target3,
      riskPoints,
      rewardPoints1,
      rewardPoints2,
      rewardPoints3,
      rrTarget1: Number(rrTarget1.toFixed(2)),
      rrTarget2: rrTarget2 !== null ? Number(rrTarget2.toFixed(2)) : null,
      rrTarget3: rrTarget3 !== null ? Number(rrTarget3.toFixed(2)) : null,
      rrAtZoneMin: Number(rrAtZoneMin.toFixed(2)),
      rrAtZoneMax: Number(rrAtZoneMax.toFixed(2)),
      entrySourceLabel: entryZone.label,
      signalExpiry,
      expiryEpoch,
      invalidationConditions: invalidationConditions.filter(Boolean),
    };
  }

  // Check if price already missed/ran past the entry zone to Target 1 (or too far away from zone after MSS)
  const priceHasMissedZone = Boolean(
    spot !== null &&
      entryZone &&
      target1 !== null &&
      ((isBull && spot >= target1) ||
        (!isBull && spot <= target1) ||
        (isBull &&
          hasConfirmedMssOrCisd &&
          spot > entryZone.high + (target1 - entryZone.high) * 0.65) ||
        (!isBull &&
          hasConfirmedMssOrCisd &&
          spot < entryZone.low - (entryZone.low - target1) * 0.65)),
  );

  // Determine whether signal relies on provisional (unclosed) trigger vs confirmed closed bars
  const isProvisional = !feedHealthy || !hasConfirmedMssOrCisd;

  // Hard Risk Validation Gate (completely independent of confluence score!)
  const riskValidation = validateTradeRisk({
    direction: dirLabel,
    livePrice: spot,
    feedHealthy,
    isStale,
    closed1mCount: tf1m.closedCount,
    isCooldownActive,
    tradePlan,
    hasConfirmedMssOrCisd,
    hasConfirmedDisplacement: dispMet,
    isProvisionalOnly: config.requireMssOrChoch && !hasConfirmedMssOrCisd,
    priceHasMissedZone,
    config,
  });

  // Exact 100-Point Confluence Score Breakdown:
  // 1) HTF alignment: 25 pts
  // 2) Liquidity & Draw on Liquidity: 20 pts
  // 3) POI & Premium/Discount confluence: 20 pts
  // 4) LTF confirmation: 20 pts
  // 5) Risk/Reward quality: 10 pts
  // 6) Data quality: 5 pts
  const htfPts = !hasValidHtfNarrative
    ? 0
    : Math.min(25, (htfAlignedCount >= 3 ? 22 : htfAlignedCount === 2 ? 18 : htfAlignedCount === 1 ? 13 : 8) + (mtf.htfAnalysis.latestBosMss?.direction === candidateDir ? 3 : 0));

  const hasClearDol = Boolean(
    mtf.htfAnalysis.nearestDrawOnLiquidity.targetPrice !== null &&
      mtf.htfAnalysis.nearestDrawOnLiquidity.direction === candidateDir,
  );
  const liqPts = (latestSweep ? (sweep5m ? 12 : 9) : 0) + (hasClearDol ? 8 : target1 !== null ? 4 : 0);

  const poiPts =
    (primaryConf ? 10 : primaryFvg || primaryOb ? 7 : primaryIfvg ? 5 : 0) +
    (pdZoneFavorable ? 5 : 0) +
    (activeFibOte?.priceInOte ? 5 : activeFibOte ? 3 : 0);

  const ltfPts =
    (m15Refined ? 5 : 0) +
    (latestDisp ? (disp5m ? 5 : 4) : 0) +
    (hasConfirmedMssOrCisd ? 6 : 0) +
    (priceInZone ? 4 : 0);

  const rrVal = tradePlan?.rrTarget1 ?? 0;
  const rrPts =
    rrVal >= Math.max(2.5, config.minRiskRewardRatio + 0.5)
      ? 10
      : rrVal >= config.minRiskRewardRatio
        ? 8
        : rrVal >= 1.5
          ? 4
          : 0;

  const htfBarsReady = [tf1d, tf4h, tf1h].filter((s) => s.closedCount >= 12).length;
  const dataPts = feedHealthy ? (htfBarsReady >= 3 ? 5 : htfBarsReady >= 1 ? 4 : 3) : 0;

  const categories: ConfluenceCategoryScore[] = [
    {
      id: 'sc-htf',
      label: 'HTF Alignment (1W/1D/4H/1H)',
      points: htfPts,
      maxPoints: 25,
      detail: mtf.htfAnalysis.summary,
    },
    {
      id: 'sc-liq',
      label: 'Liquidity & Draw on Liquidity',
      points: Math.min(20, liqPts),
      maxPoints: 20,
      detail: mtf.htfAnalysis.nearestDrawOnLiquidity.explanation,
    },
    {
      id: 'sc-poi',
      label: 'POI & Premium/Discount Confluence',
      points: Math.min(20, poiPts),
      maxPoints: 20,
      detail: `${entryZone?.label ?? 'No POI'} · HTF ${mtf.htfAnalysis.premiumDiscountZone}`,
    },
    {
      id: 'sc-ltf',
      label: 'LTF Confirmation (15M/5M/1M)',
      points: Math.min(20, ltfPts),
      maxPoints: 20,
      detail: `15M: ${m15Refined ? 'Refined' : 'Pending'} · 5M: ${sweep5m ? 'Sweep' : 'No Sweep'} · 1M: ${hasConfirmedMssOrCisd ? 'MSS/CISD' : 'Pending'}`,
    },
    {
      id: 'sc-rr',
      label: 'Risk / Reward Quality',
      points: rrPts,
      maxPoints: 10,
      detail: tradePlan
        ? `R:R 1:${tradePlan.rrTarget1.toFixed(2)} (min 1:${config.minRiskRewardRatio.toFixed(1)})`
        : 'Pending exact SL & TP1',
    },
    {
      id: 'sc-data',
      label: 'Data Quality & Closed History',
      points: dataPts,
      maxPoints: 5,
      detail: feedHealthy
        ? `LIVE 1s · ${htfBarsReady}/3 major HTFs + ${tf1m.closedCount} 1m bars`
        : 'Feed offline, stale, or insufficient closed bars',
    },
  ];

  const confluenceScore = feedHealthy
    ? Math.min(100, categories.reduce((s, c) => s + c.points, 0))
    : 0;
  const setupTier = getTierLabel(confluenceScore);

  const checklist: MtfChecklistItem[] = [
    {
      id: 'mtf-htf',
      label: '1. Higher Timeframe (1W/1D/4H/1H) Narrative Aligned',
      mandatory: config.requireHtfAlignment,
      met: htfContextMet,
      detail: mtf.htfBiasSummary,
    },
    {
      id: 'mtf-pd',
      label: `2. ${isBull ? 'Discount' : 'Premium'} Context (4H/1H)`,
      mandatory: config.requirePremiumDiscountFilter,
      met: pdZone4h1hMet,
      detail: `4H: ${dr4h?.currentZone ?? 'N/A'} · 1H: ${dr1h?.currentZone ?? 'N/A'}`,
    },
    {
      id: 'mtf-sweep',
      label: `3. ${isBull ? 'SSL' : 'BSL'} Liquidity Sweep Confirmed`,
      mandatory: config.requireLiquiditySweep,
      met: sweepMet,
      detail: latestSweep ? latestSweep.explanation : 'No confirmed sweep in active lookback.',
    },
    {
      id: 'mtf-disp',
      label: '4. Displacement Impulse Present',
      mandatory: config.requireDisplacement,
      met: dispMet,
      detail: latestDisp ? latestDisp.explanation : 'No ATR-qualified displacement candle.',
    },
    {
      id: 'mtf-mss',
      label: '5. Confirmed MSS / CHOCH / CISD',
      mandatory: config.requireMssOrChoch,
      met: mssMet,
      detail: latestShift
        ? latestShift.explanation
        : latestCisd
          ? latestCisd.explanation
          : 'Waiting for closed-candle MSS/CHOCH/CISD.',
    },
    {
      id: 'mtf-poi',
      label: '6. Valid POI (FVG+OB / FVG / OB / IFVG)',
      mandatory: config.requireFvg,
      met: poiMet,
      detail: primaryConf
        ? primaryConf.explanation
        : primaryFvg
          ? primaryFvg.explanation
          : primaryOb
            ? primaryOb.explanation
            : primaryIfvg
              ? primaryIfvg.explanation
              : 'No active unmitigated POI zone.',
    },
    {
      id: 'mtf-ote',
      label: '7. Retracement Into Fib OTE (0.62–0.79) / Entry Zone',
      mandatory: config.requireRetracementIntoEntry || config.requireOteZoneForMtf,
      met: retracementMet && oteZoneMet,
      detail: activeFibOte
        ? `${activeFibOte.explanation} (${activeFibOte.priceInOte ? 'Spot inside OTE' : 'Waiting for OTE pullback'})`
        : entryZone
          ? `Entry zone ${entryZone.low.toFixed(2)}–${entryZone.high.toFixed(2)} (${priceInZone ? 'inside' : 'outside'})`
          : 'No active Fib OTE leg.',
    },
    {
      id: 'mtf-ltf',
      label: '8. Lower-Timeframe (15M/5M/1M) Confirmation',
      mandatory: true,
      met: ltfConfirmed,
      detail: `15M: ${tf15m.bias} · 5M: ${tf5m.bias} · 1M: ${tf1m.bias}`,
    },
    {
      id: 'mtf-rr',
      label: `9. Hard Risk Gate & R:R >= 1:${config.minRiskRewardRatio.toFixed(1)}`,
      mandatory: true,
      met: riskValidation.passed,
      detail: riskValidation.passed && tradePlan
        ? `Valid SL ${tradePlan.stopLoss.toFixed(2)} -> TP1 ${tradePlan.target1.toFixed(2)} (1:${tradePlan.rrTarget1.toFixed(2)})`
        : riskValidation.rejectionReasons[0] ?? 'Risk validation failed.',
    },
    {
      id: 'mtf-health',
      label: '10. Live Non-Stale Data & Score >= 75',
      mandatory: true,
      met: feedHealthy && !isCooldownActive && confluenceScore >= 75,
      detail: !feedHealthy
        ? `Feed ${isStale ? 'STALE' : connectionStatus}`
        : isCooldownActive
          ? 'Capital cooldown active'
          : `Confluence ${confluenceScore}/100 (${setupTier})`,
    },
  ];

  // 12-Step Top-Down Narrative Sequence (for UI & Trade Setup Audit)
  const topDownSequence: TopDownStepStatus[] = [
    {
      stepNumber: 1,
      timeframe: '1w',
      label: 'Weekly Macro Structure',
      met: tf1w.closedCount >= 12 && (tf1w.bias === candidateDir || tf1w.bias === 'NEUTRAL'),
      provisional: tf1w.closedCount < 12,
      detail: tf1w.closedCount < 12 ? `Insufficient 1W closed bars (${tf1w.closedCount}/12)` : `${tf1w.bias} · ${tf1w.trendStructure}`,
    },
    {
      stepNumber: 2,
      timeframe: '1d',
      label: 'Daily Structure & Dealing Range',
      met: tf1d.closedCount >= 12 && (tf1d.bias === candidateDir || tf1d.bias === 'NEUTRAL'),
      provisional: tf1d.closedCount < 12,
      detail: tf1d.closedCount < 12 ? `Insufficient 1D closed bars (${tf1d.closedCount}/12)` : `${tf1d.bias} · ${tf1d.dealingRange?.currentZone ?? 'Range'}`,
    },
    {
      stepNumber: 3,
      timeframe: '4h',
      label: '4H Institutional Dealing Range',
      met: tf4h.closedCount >= 12 && (tf4h.bias === candidateDir || tf4h.bias === 'NEUTRAL'),
      provisional: tf4h.closedCount < 12,
      detail: tf4h.closedCount < 12 ? `Insufficient 4H closed bars (${tf4h.closedCount}/12)` : `${tf4h.bias} · ${tf4h.fvgs.filter((f) => f.status !== 'FILLED').length} active FVGs`,
    },
    {
      stepNumber: 4,
      timeframe: '1h',
      label: '1H Point of Interest & Refined Bias',
      met: tf1h.bias === candidateDir || tf1h.fvgs.some((f) => f.direction === candidateDir && f.status !== 'FILLED') || tf1h.orderBlocks.some((o) => o.direction === candidateDir && o.status !== 'INVALIDATED'),
      provisional: false,
      detail: `${tf1h.bias} · ${tf1h.orderBlocks.filter((o) => o.direction === candidateDir && o.status !== 'INVALIDATED').length} OBs`,
    },
    {
      stepNumber: 5,
      timeframe: '4h',
      label: isBull ? 'Price in Discount / Value Zone' : 'Price in Premium / Value Zone',
      met: pdZoneFavorable,
      provisional: false,
      detail: `HTF Zone: ${mtf.htfAnalysis.premiumDiscountZone}`,
    },
    {
      stepNumber: 6,
      timeframe: '15m',
      label: '15M Setup Refinement Area',
      met: m15Refined,
      provisional: false,
      detail: m15Refined ? `15M refined (${tf15m.bias})` : 'Awaiting 15M refinement',
    },
    {
      stepNumber: 7,
      timeframe: '5m',
      label: isBull ? '5M/LTF Sell-Side Liquidity Sweep' : '5M/LTF Buy-Side Liquidity Sweep',
      met: sweepMet,
      provisional: false,
      detail: latestSweep ? latestSweep.explanation : 'Pending liquidity sweep',
    },
    {
      stepNumber: 8,
      timeframe: '5m',
      label: '5M/LTF Displacement Impulse',
      met: dispMet,
      provisional: false,
      detail: latestDisp ? latestDisp.explanation : 'Pending displacement impulse',
    },
    {
      stepNumber: 9,
      timeframe: '1m',
      label: '1M Confirmed MSS / CHOCH / CISD',
      met: hasConfirmedMssOrCisd,
      provisional: !hasConfirmedMssOrCisd,
      detail: latestShift ? latestShift.explanation : latestCisd ? latestCisd.explanation : 'Pending closed MSS/CISD',
    },
    {
      stepNumber: 10,
      timeframe: '1m',
      label: '1M Entry FVG / OB / Confluence',
      met: Boolean(primaryConf || primaryFvg || primaryOb || primaryIfvg),
      provisional: false,
      detail: entryZone ? `${entryZone.label} ${entryZone.low.toFixed(2)}–${entryZone.high.toFixed(2)}` : 'No active entry POI',
    },
    {
      stepNumber: 11,
      timeframe: '1m',
      label: 'Retracement Into Valid FVG/OTE Zone',
      met: priceInZone && oteZoneMet,
      provisional: false,
      detail: priceInZone ? 'Spot inside executable entry zone' : 'Waiting for retracement into zone',
    },
    {
      stepNumber: 12,
      timeframe: '1m',
      label: 'Hard Risk Engine Validation',
      met: riskValidation.passed,
      provisional: false,
      detail: riskValidation.passed ? 'All risk checks passed' : riskValidation.rejectionReasons[0] ?? 'Risk check pending/failed',
    },
  ];

  // Three Decision States: ENTER / WAIT / NO TRADE
  const allTechnicalMandatoryMet = checklist
    .slice(0, 8)
    .every((c) => !c.mandatory || c.met);

  let primaryDecision: PrimaryTradeDecision = 'NO TRADE';
  let decision: IctDecision = 'WAIT / NO TRADE';
  let actionLabel: MtfSignalEvaluation['actionLabel'] = 'NO TRADE';
  let decisionReason = '';

  const ltfReadyForEnter =
    feedHealthy &&
    !isCooldownActive &&
    allTechnicalMandatoryMet &&
    riskValidation.passed &&
    confluenceScore >= 75;

  if (ltfReadyForEnter) {
    primaryDecision = 'ENTER';
    decision = isBull ? 'ENTER UP' : 'ENTER DOWN';
    actionLabel = decision;
    decisionReason = `ENTER ${dirLabel}: Top-down ${candidateDir} narrative (${mtf.htfAnalysis.marketPhase}), closed-candle confirmation, valid entry zone, and Risk/Reward 1:${tradePlan?.rrTarget1.toFixed(2)} all validated.`;
  } else if (!feedHealthy || isCooldownActive) {
    primaryDecision = 'NO TRADE';
    actionLabel = 'NO TRADE';
    decisionReason = !feedHealthy
      ? `NO TRADE — Market feed is ${isStale ? 'STALE' : connectionStatus} or closed 1m history (${tf1m.closedCount}/30) is insufficient.`
      : 'NO TRADE — Daily capital loss cooldown is active.';
  } else if (!hasValidHtfNarrative) {
    primaryDecision = 'NO TRADE';
    actionLabel = 'NO TRADE';
    decisionReason = `NO TRADE — Higher timeframes (1W/1D/4H/1H) are mixed or neutral without a dominant institutional narrative.`;
  } else if (priceHasMissedZone) {
    primaryDecision = 'NO TRADE';
    actionLabel = 'NO TRADE';
    decisionReason = `NO TRADE — Price has already moved beyond the valid entry zone toward Target 1; chasing entries is blocked.`;
  } else if (allTechnicalMandatoryMet && !riskValidation.passed) {
    primaryDecision = 'NO TRADE';
    actionLabel = 'NO TRADE';
    decisionReason = `NO TRADE — Rejected by hard risk validation: ${riskValidation.rejectionReasons[0]}.`;
  } else if (confluenceScore < 60 && htfAlignedCount === 0) {
    primaryDecision = 'NO TRADE';
    actionLabel = 'NO TRADE';
    decisionReason = `NO TRADE — Setup quality score (${confluenceScore}/100) is below minimum 60 threshold and HTF narrative lacks support.`;
  } else {
    primaryDecision = 'WAIT';
    actionLabel = 'WAIT';
    const missingItems = checklist
      .filter((c) => c.mandatory && !c.met)
      .map((c) => c.label.replace(/^\d+\.\s*/, ''));
    decisionReason = `WAIT — Higher-timeframe ${candidateDir} narrative is valid (${mtf.htfAnalysis.marketPhase}), awaiting ${missingItems.slice(0, 2).join(' and ') || 'entry retracement / LTF confirmation'}.`;
  }

  const ltfExecutionStatus =
    primaryDecision === 'ENTER'
      ? `Confirmed ${dirLabel} Trigger`
      : priceHasMissedZone
        ? 'Entry Missed / Extended'
        : hasConfirmedMssOrCisd && !priceInZone
          ? 'Awaiting Pullback Into Entry Zone'
          : latestSweep && dispMet
            ? 'Awaiting 1M Closed MSS / CISD'
            : 'Monitoring 15M/5M Liquidity Sweep';

  const nextExpectedSetup =
    htfDominant === 'NEUTRAL'
      ? 'Wait for 4H/1H closed BOS or MSS to establish HTF bias'
      : isBull
        ? `${mtf.htfAnalysis.marketPhase === 'RETRACEMENT' ? '5M SSL sweep + 1M bullish MSS/FVG' : 'Pullback to discount POI'} targeting ${target1 !== null ? target1.toFixed(2) : mtf.htfAnalysis.nearestDrawOnLiquidity.label}`
        : `${mtf.htfAnalysis.marketPhase === 'RETRACEMENT' ? '5M BSL sweep + 1M bearish MSS/FVG' : 'Pullback to premium POI'} targeting ${target1 !== null ? target1.toFixed(2) : mtf.htfAnalysis.nearestDrawOnLiquidity.label}`;

  const setupLabel = `${candidateDir} ${
    latestSweep ? 'Sweep + ' : ''
  }${latestShift ? `${latestShift.kind} + ` : latestCisd ? 'CISD + ' : ''}${
    primaryConf ? 'FVG/OB' : activeFibOte?.priceInOte ? 'Fib OTE' : primaryFvg ? 'FVG' : primaryOb ? 'OB' : 'Structure'
  }`;

  const setupExplanation = decisionReason;

  return {
    id: `mtf-${candidateDir}-${tf1m.swings[tf1m.swings.length - 1]?.epoch ?? 0}`,
    decision,
    primaryDecision,
    actionLabel,
    direction: primaryDecision === 'NO TRADE' && htfDominant === 'NEUTRAL' ? 'NEUTRAL' : dirLabel,
    htfBias: htfDominant,
    marketPhase: mtf.htfAnalysis.marketPhase,
    isProvisional,
    setupLabel,
    setupTier,
    entryZone,
    stopLoss,
    target1,
    target2,
    target3,
    riskRewardRatio: tradePlan?.rrTarget1 ?? null,
    tradePlan,
    riskValidation,
    confluenceScore,
    scoreBreakdown: {
      total: confluenceScore,
      tierLabel: setupTier,
      categories,
    },
    timeframeAlignment: mtf.alignmentSummary,
    ltfExecutionStatus,
    nextExpectedSetup,
    decisionReason,
    setupExplanation,
    invalidationConditions: invalidationConditions.filter(Boolean),
    expirationCondition: signalExpiry,
    checklist,
    topDownSequence,
    activeFibOte,
    generatedAtMs: Date.now(),
  };
}
