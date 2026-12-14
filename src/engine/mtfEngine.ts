import { evaluateFrozenOte } from './fibonacciOte';
import { analyzeTimeframePatterns } from './ictPatterns';
import { ALL_CHART_INTERVALS } from './candleAggregator';
import type {
  FibonacciOteSetup,
  HtfBias,
  IctConfig,
  IctDecision,
  IctReferenceLevels,
  MtfChecklistItem,
  MtfIctSnapshot,
  MtfSignalEvaluation,
  MtfTimeframeRow,
  TimeframePatternSnapshot,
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

function computeHtfBias(byTf: Record<ChartInterval, TimeframePatternSnapshot>): {
  htfBias: HtfBias;
  summary: string;
} {
  // Top-down weighted vote: 1D (3), 4H (3), 1H (2), 1W (2), 30m (1), 15m (1)
  const weights: { tf: ChartInterval; w: number }[] = [
    { tf: '1w', w: 2 },
    { tf: '1d', w: 3 },
    { tf: '4h', w: 3 },
    { tf: '1h', w: 2 },
    { tf: '30m', w: 1 },
    { tf: '15m', w: 1 },
  ];

  let bullScore = 0;
  let bearScore = 0;
  const activeLabels: string[] = [];

  for (const item of weights) {
    const snap = byTf[item.tf];
    if (!snap || snap.closedCount < 12) continue;
    if (snap.bias === 'BULLISH') {
      bullScore += item.w;
      activeLabels.push(`${item.tf.toUpperCase()}:BULL`);
    } else if (snap.bias === 'BEARISH') {
      bearScore += item.w;
      activeLabels.push(`${item.tf.toUpperCase()}:BEAR`);
    }
  }

  let htfBias: HtfBias = 'NEUTRAL';
  if (bullScore >= bearScore + 2 && bullScore >= 3) htfBias = 'BULLISH';
  else if (bearScore >= bullScore + 2 && bearScore >= 3) htfBias = 'BEARISH';

  const summary =
    activeLabels.length > 0
      ? `Top-Down HTF (${htfBias}): ${activeLabels.join(' · ')}`
      : 'Collecting higher-timeframe closed structure.';

  return { htfBias, summary };
}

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

  const { htfBias, summary: htfBiasSummary } = computeHtfBias(byTimeframe);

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
        supportConflictNote = `Neutral range — does not oppose ${primaryDirection}`;
      } else {
        supportsPrimaryIdea = 'CONFLICTS';
        supportConflictNote = `Conflicts: ${tf.toUpperCase()} is ${snap.bias} vs primary ${primaryDirection}`;
      }
    }

    return {
      timeframe: tf,
      label: TIMEFRAME_LABELS[tf],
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
      supportsPrimaryIdea,
      supportConflictNote,
    };
  });

  // Build Reference Levels (PDH/PDL, PWH/PWL, Prev 1m/5m/15m/1h/4h, UTC session H/L)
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

  // Pick primary Fibonacci OTE from 15m, 5m, 1h, or 1m matching primary bias
  const oteCandidates = [
    byTimeframe['15m'].fibOte,
    byTimeframe['5m'].fibOte,
    byTimeframe['1h'].fibOte,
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
  const allSweeps = TOP_DOWN_ORDER.flatMap((tf) => byTimeframe[tf].sweeps)
    .sort((a, b) => b.epoch - a.epoch);
  const allStructureShifts = TOP_DOWN_ORDER.flatMap((tf) => byTimeframe[tf].structureShifts)
    .sort((a, b) => b.epoch - a.epoch);

  const alignedCount = matrix.filter((r) => r.supportsPrimaryIdea === 'SUPPORTS').length;
  const conflictCount = matrix.filter((r) => r.supportsPrimaryIdea === 'CONFLICTS').length;
  const alignmentSummary =
    primaryDirection === 'NEUTRAL'
      ? 'Multi-timeframe context is currently neutral/mixed.'
      : `${alignedCount}/${matrix.length} timeframes support ${primaryDirection} (${conflictCount} conflicting).`;

  return {
    analyzedAtMs: Date.now(),
    byTimeframe,
    matrix,
    htfBias,
    htfBiasSummary,
    ltfEntryBias,
    alignmentSummary,
    referenceLevels,
    primaryFibOte,
    allActiveFvgs,
    allInverseFvgs,
    allOrderBlocks,
    allSweeps,
    allStructureShifts,
  };
}

/**
 * Full Multi-Timeframe ICT + Fibonacci OTE Entry Decision Engine.
 * Supports anchor freezing when `frozenOteAnchor` is supplied by caller for active setups.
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

  const spot = livePrice ?? null;
  const feedHealthy =
    connectionStatus === 'LIVE' && !isStale && spot !== null && tf1m.closedCount >= 30;

  // Determine candidate direction from HTF bias or active 15m/5m/1m sweep+MSS
  const candidateDir: 'BULLISH' | 'BEARISH' =
    mtf.htfBias !== 'NEUTRAL'
      ? mtf.htfBias
      : tf15m.bias !== 'NEUTRAL'
        ? tf15m.bias
        : tf5m.bias !== 'NEUTRAL'
          ? tf5m.bias
          : tf1m.bias !== 'NEUTRAL'
            ? tf1m.bias
            : 'BULLISH';

  const isBull = candidateDir === 'BULLISH';
  const dirLabel: 'UP' | 'DOWN' = isBull ? 'UP' : 'DOWN';

  // Active Fib OTE (use frozen anchor if direction matches & still valid, else detected primary)
  let activeFibOte: FibonacciOteSetup | null =
    frozenOteAnchor && frozenOteAnchor.direction === candidateDir
      ? evaluateFrozenOte(frozenOteAnchor, spot)
      : mtf.primaryFibOte && mtf.primaryFibOte.direction === candidateDir
        ? mtf.primaryFibOte
        : [tf5m.fibOte, tf15m.fibOte, tf1h.fibOte, tf1m.fibOte].find(
            (x) => x && x.direction === candidateDir,
          ) ?? null;

  // 1. HTF context (1D / 4H / 1H) alignment
  const htfNonContradictory =
    (tf1d.closedCount < 12 || tf1d.bias === 'NEUTRAL' || tf1d.bias === candidateDir) &&
    (tf4h.closedCount < 12 || tf4h.bias === 'NEUTRAL' || tf4h.bias === candidateDir) &&
    (tf1h.closedCount < 12 || tf1h.bias === 'NEUTRAL' || tf1h.bias === candidateDir);

  const hasHtfTilt =
    tf1d.bias === candidateDir ||
    tf4h.bias === candidateDir ||
    tf1h.bias === candidateDir ||
    tf15m.bias === candidateDir;

  const htfContextMet = !config.requireHtfAlignment || (htfNonContradictory && hasHtfTilt);

  // 2. 4H / 1H Discount (bullish) or Premium (bearish)
  const dr4h = tf4h.dealingRange;
  const dr1h = tf1h.dealingRange;
  const pdZone4h1hMet =
    !config.requirePremiumDiscountFilter ||
    (isBull
      ? (dr4h ? dr4h.currentZone !== 'PREMIUM' : true) &&
        (dr1h ? dr1h.currentZone !== 'PREMIUM' : true)
      : (dr4h ? dr4h.currentZone !== 'DISCOUNT' : true) &&
        (dr1h ? dr1h.currentZone !== 'DISCOUNT' : true));

  // 3. Liquidity sweep confirmed (1m/5m/15m)
  const matchingSweeps = [...tf1m.sweeps, ...tf5m.sweeps, ...tf15m.sweeps].filter(
    (s) => s.direction === candidateDir,
  );
  const latestSweep = matchingSweeps.sort((a, b) => b.epoch - a.epoch)[0] ?? null;
  const sweepMet = !config.requireLiquiditySweep || Boolean(latestSweep);

  // 4. Displacement candle present (1m/5m/15m)
  const matchingDisp = [...tf1m.displacements, ...tf5m.displacements, ...tf15m.displacements].filter(
    (d) => d.direction === candidateDir,
  );
  const latestDisp = matchingDisp.sort((a, b) => b.epoch - a.epoch)[0] ?? null;
  const dispMet = !config.requireDisplacement || Boolean(latestDisp);

  // 5. MSS / CHOCH confirmed (1m or 5m)
  const matchingShifts = [...tf1m.structureShifts, ...tf5m.structureShifts].filter(
    (sh) => sh.direction === candidateDir && (sh.kind === 'MSS' || sh.kind === 'CHOCH'),
  );
  const latestShift = matchingShifts.sort((a, b) => b.epoch - a.epoch)[0] ?? null;
  const mssMet = !config.requireMssOrChoch || Boolean(latestShift);

  // 6. Valid POI (FVG / IFVG / Order Block / Breaker Block) — pick freshest active POI
  const candidateFvgs = [...tf1m.fvgs, ...tf5m.fvgs, ...tf15m.fvgs]
    .filter((f) => f.direction === candidateDir && f.status !== 'FILLED')
    .sort((a, b) => b.createdEpoch - a.createdEpoch);
  const candidateObs = [...tf1m.orderBlocks, ...tf5m.orderBlocks, ...tf15m.orderBlocks]
    .filter((o) => o.direction === candidateDir && o.status !== 'INVALIDATED')
    .sort((a, b) => b.createdEpoch - a.createdEpoch);
  const candidateIfvgs = [...tf1m.inverseFvgs, ...tf5m.inverseFvgs]
    .filter((i) => i.direction === candidateDir && i.status === 'ACTIVE')
    .sort((a, b) => b.invertedEpoch - a.invertedEpoch);

  const primaryFvg = candidateFvgs[0] ?? null;
  const primaryOb = candidateObs[0] ?? null;
  const primaryIfvg = candidateIfvgs[0] ?? null;
  const poiMet = !config.requireFvg || Boolean(primaryFvg || primaryOb || primaryIfvg);

  // Build entry zone from OTE overlap (if intersecting) or FVG/OB/IFVG/OTE
  const overlapLow =
    activeFibOte && primaryFvg ? Math.max(activeFibOte.oteLow, primaryFvg.low) : null;
  const overlapHigh =
    activeFibOte && primaryFvg ? Math.min(activeFibOte.oteHigh, primaryFvg.high) : null;
  const hasRealOverlap =
    overlapLow !== null && overlapHigh !== null && overlapLow <= overlapHigh;

  const entryZone = hasRealOverlap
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
          label: 'Active FVG POI',
        }
      : primaryOb
        ? {
            low: primaryOb.low,
            high: primaryOb.high,
            midpoint: primaryOb.midpoint,
            label: 'Order Block POI',
          }
        : primaryIfvg
          ? {
              low: primaryIfvg.low,
              high: primaryIfvg.high,
              midpoint: primaryIfvg.midpoint,
              label: 'Inverse FVG POI',
            }
          : activeFibOte
            ? {
                low: activeFibOte.oteLow,
                high: activeFibOte.oteHigh,
                midpoint: activeFibOte.oteMidpoint705,
                label: 'Fibonacci OTE (62%–79%)',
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

  // 8. LTF (5m / 1m) confirmation
  const ltfConfirmed =
    tf1m.bias === candidateDir || (tf5m.bias === candidateDir && Boolean(latestShift));

  // 9. Stop Loss & Targets & R:R calculation
  const stopLoss = isBull
    ? latestSweep?.extremePrice ?? activeFibOte?.swingStartPrice ?? primaryOb?.low ?? primaryFvg?.low ?? null
    : latestSweep?.extremePrice ?? activeFibOte?.swingStartPrice ?? primaryOb?.high ?? primaryFvg?.high ?? null;

  const bslTargets = Array.from(
    new Set([
      ...tf1m.bslLevels,
      ...tf5m.bslLevels,
      ...tf15m.bslLevels,
      ...(mtf.referenceLevels.pdh ? [mtf.referenceLevels.pdh] : []),
    ]),
  )
    .filter((p) => (spot !== null ? p > spot : true))
    .sort((a, b) => a - b);

  const sslTargets = Array.from(
    new Set([
      ...tf1m.sslLevels,
      ...tf5m.sslLevels,
      ...tf15m.sslLevels,
      ...(mtf.referenceLevels.pdl ? [mtf.referenceLevels.pdl] : []),
    ]),
  )
    .filter((p) => (spot !== null ? p < spot : true))
    .sort((a, b) => b - a);

  const target1 = isBull
    ? bslTargets[0] ?? activeFibOte?.swingEndPrice ?? mtf.referenceLevels.prev15mHigh ?? null
    : sslTargets[0] ?? activeFibOte?.swingEndPrice ?? mtf.referenceLevels.prev15mLow ?? null;

  const target2 = isBull
    ? bslTargets[1] ?? mtf.referenceLevels.pdh ?? null
    : sslTargets[1] ?? mtf.referenceLevels.pdl ?? null;

  const entryRef = spot ?? entryZone?.midpoint ?? null;
  let riskRewardRatio: number | null = null;
  if (entryRef !== null && stopLoss !== null && target1 !== null) {
    const risk = Math.abs(entryRef - stopLoss);
    const reward = Math.abs(target1 - entryRef);
    if (risk > 0.01) {
      riskRewardRatio = Number((reward / risk).toFixed(2));
    }
  }
  const rrMet =
    riskRewardRatio !== null && riskRewardRatio >= Math.max(1.0, config.minRiskRewardRatio);

  const checklist: MtfChecklistItem[] = [
    {
      id: 'mtf-htf',
      label: '1. Higher Timeframe (1D/4H/1H) Context Aligned',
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
      label: '5. MSS / CHOCH Confirmed',
      mandatory: config.requireMssOrChoch,
      met: mssMet,
      detail: latestShift ? latestShift.explanation : 'Waiting for closed-candle MSS/CHOCH.',
    },
    {
      id: 'mtf-poi',
      label: '6. Valid POI (FVG / IFVG / OB) Aligned',
      mandatory: config.requireFvg,
      met: poiMet,
      detail: primaryFvg
        ? primaryFvg.explanation
        : primaryOb
          ? primaryOb.explanation
          : primaryIfvg
            ? primaryIfvg.explanation
            : 'No active unmitigated POI zone.',
    },
    {
      id: 'mtf-ote',
      label: '7. Retracement Into Fib OTE (62%–79%) / Entry Zone',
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
      label: '8. Lower-Timeframe (5m/1m) Confirmation',
      mandatory: true,
      met: ltfConfirmed,
      detail: `5m: ${tf5m.bias} · 1m: ${tf1m.bias}`,
    },
    {
      id: 'mtf-rr',
      label: `9. Clear Stop & Target R:R >= ${config.minRiskRewardRatio.toFixed(1)}`,
      mandatory: true,
      met: Boolean(stopLoss !== null && target1 !== null && rrMet),
      detail:
        riskRewardRatio !== null
          ? `R:R ${riskRewardRatio}:1 (SL ${stopLoss?.toFixed(2)} -> T1 ${target1?.toFixed(2)})`
          : 'Stop or opposing liquidity target not clear.',
    },
    {
      id: 'mtf-health',
      label: '10. Live Non-Stale Data & Risk Clear',
      mandatory: true,
      met: feedHealthy && !isCooldownActive,
      detail: !feedHealthy
        ? `Feed ${isStale ? 'STALE' : connectionStatus}`
        : isCooldownActive
          ? 'Capital cooldown active'
          : 'Live 1s stream healthy',
    },
  ];

  const allMandatoryMet = checklist.every((c) => !c.mandatory || c.met);
  let decision: IctDecision = 'WAIT / NO TRADE';
  if (allMandatoryMet) {
    decision = dirLabel === 'UP' ? 'ENTER UP' : 'ENTER DOWN';
  }

  // Deterministic confluence score /100 (explicitly NOT a win probability)
  const weights = [15, 8, 14, 12, 14, 12, 10, 8, 5, 2];
  const confluenceScore = feedHealthy
    ? checklist.reduce((sum, item, idx) => sum + (item.met ? weights[idx] : 0), 0)
    : 0;

  const missingMandatory = checklist
    .filter((c) => c.mandatory && !c.met)
    .map((c) => c.label.replace(/^\d+\.\s*/, ''));

  const setupExplanation =
    decision === 'WAIT / NO TRADE'
      ? `WAIT / NO TRADE — Missing required confirmations: ${missingMandatory.join(', ') || 'Waiting for complete multi-timeframe alignment'}.`
      : `${decision} setup aligned across ${mtf.alignmentSummary} Entry near ${entryZone ? `${entryZone.low.toFixed(2)}–${entryZone.high.toFixed(2)}` : spot?.toFixed(2)} targeting ${target1?.toFixed(2)}.`;

  const invalidationConditions: string[] = [];
  if (stopLoss !== null) {
    invalidationConditions.push(
      isBull
        ? `1m or 5m candle closes below structural invalidation ${stopLoss.toFixed(2)}.`
        : `1m or 5m candle closes above structural invalidation ${stopLoss.toFixed(2)}.`,
    );
  }
  if (primaryFvg) invalidationConditions.push(primaryFvg.invalidationCondition ?? '');
  if (latestShift?.invalidationCondition) {
    invalidationConditions.push(latestShift.invalidationCondition);
  }
  invalidationConditions.push('HTF 1H/4H structure flips against setup or live feed turns stale.');

  const setupLabel = `${candidateDir} ${
    latestSweep ? 'Sweep + ' : ''
  }${latestShift ? `${latestShift.kind} + ` : ''}${
    activeFibOte?.priceInOte ? 'Fib OTE' : primaryFvg ? 'FVG' : primaryOb ? 'OB' : 'Structure'
  }`;

  return {
    id: `mtf-${candidateDir}-${tf1m.swings[tf1m.swings.length - 1]?.epoch ?? 0}`,
    decision,
    direction: decision === 'WAIT / NO TRADE' && mtf.htfBias === 'NEUTRAL' ? 'NEUTRAL' : dirLabel,
    htfBias: mtf.htfBias,
    setupLabel,
    entryZone,
    stopLoss,
    target1,
    target2,
    riskRewardRatio,
    confluenceScore,
    timeframeAlignment: mtf.alignmentSummary,
    setupExplanation,
    invalidationConditions: invalidationConditions.filter(Boolean),
    expirationCondition: `Setup expires if price reaches Target 1 (${target1?.toFixed(2) ?? '—'}) before retracing, or after ${config.maxSetupAgeBars} closed bars without trigger.`,
    checklist,
    activeFibOte,
    generatedAtMs: Date.now(),
  };
}
