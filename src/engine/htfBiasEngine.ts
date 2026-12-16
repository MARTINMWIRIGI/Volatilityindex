import type {
  DrawOnLiquidity,
  FvgObConfluence,
  HtfBias,
  HtfBiasAnalysis,
  HtfTimeframeBreakdown,
  IctCisd,
  IctFairValueGap,
  IctOrderBlock,
  IctReferenceLevels,
  IctStructureShift,
  MarketPhase,
  TimeframePatternSnapshot,
  TimeframeRole,
} from '../types/ict';
import type { ChartInterval } from '../types/trading';

export const COORDINATED_TIMEFRAME_ROLES: Record<ChartInterval, TimeframeRole> = {
  '1w': 'Macro Directional Bias',
  '1d': 'Daily Structure & Dealing Range',
  '4h': 'Institutional Liquidity & Major POIs',
  '1h': 'Refined Bias & Entry Zones',
  '30m': 'Intermediate Trend Context',
  '15m': 'Setup Refinement',
  '5m': 'Liquidity Sweep & Displacement',
  '1m': 'Precise Entry Trigger',
};

const HTF_LIST: ('1w' | '1d' | '4h' | '1h')[] = ['1w', '1d', '4h', '1h'];

function inferTimeframePhase(
  snap: TimeframePatternSnapshot,
  dominantBias: HtfBias,
): MarketPhase {
  if (snap.closedCount < 12 || snap.bias === 'NEUTRAL') return 'CONSOLIDATION';
  const dr = snap.dealingRange;
  if (!dr) return 'CONSOLIDATION';

  // If directional bias is BULLISH and price is pulling back into Discount (or < 55%), it is retracing into value;
  // if price is pushing toward upper range / BSL (> 62%) with recent displacement, it is expanding.
  if (dominantBias === 'BULLISH') {
    if (dr.currentPercent <= 52) return 'RETRACEMENT';
    if (dr.currentPercent >= 62 || snap.displacements.slice(-1)[0]?.direction === 'BULLISH') {
      return 'EXPANSION';
    }
    return 'RETRACEMENT';
  }
  if (dominantBias === 'BEARISH') {
    if (dr.currentPercent >= 48) return 'RETRACEMENT';
    if (dr.currentPercent <= 38 || snap.displacements.slice(-1)[0]?.direction === 'BEARISH') {
      return 'EXPANSION';
    }
    return 'RETRACEMENT';
  }
  return 'CONSOLIDATION';
}

/**
 * Dedicated Higher-Timeframe Directional Bias Engine (1W, 1D, 4H, 1H).
 * Evaluates each HTF independently first, then synthesizes dominant bias,
 * external/internal liquidity targets, dealing range, important POIs, Draw on Liquidity,
 * and market phase (EXPANSION vs RETRACEMENT vs CONSOLIDATION).
 */
export function analyzeHtfBias(params: {
  byTimeframe: Record<ChartInterval, TimeframePatternSnapshot>;
  referenceLevels: IctReferenceLevels;
  livePrice: number | null;
}): HtfBiasAnalysis {
  const { byTimeframe, referenceLevels, livePrice } = params;

  // Weighted HTF directional scoring:
  // 1W (2.5), 1D (3.0), 4H (3.0), 1H (2.0) — note we do NOT require every HTF to agree
  // so healthy 4H/1H retracements inside a 1W/1D trend are still identified cleanly.
  const weights: Record<'1w' | '1d' | '4h' | '1h', number> = {
    '1w': 2.5,
    '1d': 3.0,
    '4h': 3.0,
    '1h': 2.0,
  };

  let bullWeight = 0;
  let bearWeight = 0;
  const votedNotes: string[] = [];

  for (const tf of HTF_LIST) {
    const snap = byTimeframe[tf];
    if (!snap || snap.closedCount < 12) continue;

    // Combine swing-structure bias with latest BOS/MSS/CISD confirmation on that TF
    const latestShift = snap.structureShifts[snap.structureShifts.length - 1] ?? null;
    const latestCisd = snap.cisds[snap.cisds.length - 1] ?? null;

    let effectiveBias: HtfBias = snap.bias;
    if (effectiveBias === 'NEUTRAL' && latestShift) {
      effectiveBias = latestShift.direction;
    }

    if (effectiveBias === 'BULLISH') {
      bullWeight += weights[tf];
      votedNotes.push(`${tf.toUpperCase()} BULLISH (${snap.trendStructure})`);
    } else if (effectiveBias === 'BEARISH') {
      bearWeight += weights[tf];
      votedNotes.push(`${tf.toUpperCase()} BEARISH (${snap.trendStructure})`);
    } else {
      votedNotes.push(`${tf.toUpperCase()} NEUTRAL`);
    }

    // Extra structural weight for recent confirmed CISD matching TF bias
    if (latestCisd && latestCisd.status !== 'INVALIDATED' && latestCisd.direction === effectiveBias) {
      if (effectiveBias === 'BULLISH') bullWeight += 0.5;
      else if (effectiveBias === 'BEARISH') bearWeight += 0.5;
    }
  }

  let dominantBias: HtfBias = 'NEUTRAL';
  if (bullWeight >= bearWeight + 2.0 && bullWeight >= 3.0) {
    dominantBias = 'BULLISH';
  } else if (bearWeight >= bullWeight + 2.0 && bearWeight >= 3.0) {
    dominantBias = 'BEARISH';
  }

  // Primary dealing range: prefer 1D when sufficient, else 4H, else 1H
  const dr1d = byTimeframe['1d'].dealingRange;
  const dr4h = byTimeframe['4h'].dealingRange;
  const dr1h = byTimeframe['1h'].dealingRange;
  const activeDealingRange = dr4h ?? dr1d ?? dr1h ?? null;
  const premiumDiscountZone: HtfBiasAnalysis['premiumDiscountZone'] =
    activeDealingRange?.currentZone ?? 'UNAVAILABLE';

  // Per-HTF independent breakdown
  const timeframeBreakdowns: HtfTimeframeBreakdown[] = HTF_LIST.map((tf) => {
    const snap = byTimeframe[tf];
    const latestShift = snap.structureShifts[snap.structureShifts.length - 1] ?? null;
    const latestCisd = snap.cisds[snap.cisds.length - 1] ?? null;
    const activeFvgs = snap.fvgs.filter((f) => f.status !== 'FILLED');
    const activeObs = [
      ...snap.orderBlocks,
      ...snap.breakerBlocks,
      ...snap.mitigationBlocks,
    ].filter((o) => o.status !== 'INVALIDATED');
    const phase = inferTimeframePhase(snap, dominantBias !== 'NEUTRAL' ? dominantBias : snap.bias);

    const internalLiquidity: string[] = [];
    for (const eq of snap.equalLevels.filter((e) => !e.swept).slice(0, 2)) {
      internalLiquidity.push(`${eq.type} @ ${eq.price.toFixed(2)}`);
    }
    for (const f of activeFvgs.slice(-2)) {
      internalLiquidity.push(`${f.direction} FVG ${f.low.toFixed(2)}–${f.high.toFixed(2)}`);
    }

    const latestBosMss = latestShift
      ? `${latestShift.direction} ${latestShift.kind} @ ${latestShift.brokenLevel.toFixed(2)}`
      : latestCisd
        ? `${latestCisd.direction} CISD @ ${latestCisd.deliveryOpenLevel.toFixed(2)}`
        : 'No recent confirmed shift';

    let narrativeNote = '';
    if (snap.closedCount < 12) {
      narrativeNote = `Insufficient closed ${tf.toUpperCase()} bars (${snap.closedCount}/12) — degraded gracefully.`;
    } else if (dominantBias !== 'NEUTRAL' && snap.bias !== dominantBias && snap.bias !== 'NEUTRAL') {
      narrativeNote = `${tf.toUpperCase()} is in counter-trend ${phase.toLowerCase()} (${snap.bias}) relative to dominant ${dominantBias} HTF narrative.`;
    } else {
      narrativeNote = `${tf.toUpperCase()} supports ${snap.bias} (${snap.trendStructure}) · ${phase.toLowerCase()} in ${snap.dealingRange?.currentZone ?? 'range'}.`;
    }

    return {
      timeframe: tf,
      role: COORDINATED_TIMEFRAME_ROLES[tf],
      bias: snap.bias,
      closedCount: snap.closedCount,
      structure: snap.trendStructure,
      latestBosMss,
      dealingRange: snap.dealingRange,
      premiumDiscount: snap.dealingRange?.currentZone ?? 'UNAVAILABLE',
      externalLiquidity: {
        bsl: snap.bslLevels[0] ?? null,
        ssl: snap.sslLevels[0] ?? null,
      },
      internalLiquidity,
      importantFvgsCount: activeFvgs.length,
      importantObsCount: activeObs.length,
      phase,
      narrativeNote,
    };
  });

  // Important HTF POIs (FVGs, Order Blocks, FVG+OB Confluences across 1W/1D/4H/1H)
  const importantFvgs: IctFairValueGap[] = HTF_LIST.flatMap((tf) =>
    byTimeframe[tf].fvgs.filter((f) => f.status !== 'FILLED'),
  ).sort((a, b) => b.createdEpoch - a.createdEpoch);

  const importantOrderBlocks: IctOrderBlock[] = HTF_LIST.flatMap((tf) => [
    ...byTimeframe[tf].orderBlocks,
    ...byTimeframe[tf].breakerBlocks,
    ...byTimeframe[tf].mitigationBlocks,
  ])
    .filter((o) => o.status !== 'INVALIDATED')
    .sort((a, b) => b.createdEpoch - a.createdEpoch);

  const fvgObConfluences: FvgObConfluence[] = HTF_LIST.flatMap(
    (tf) => byTimeframe[tf].fvgObConfluences,
  ).sort((a, b) => b.createdEpoch - a.createdEpoch);

  // Latest HTF structure shift & CISD
  const allHtfShifts: IctStructureShift[] = HTF_LIST.flatMap(
    (tf) => byTimeframe[tf].structureShifts,
  ).sort((a, b) => b.epoch - a.epoch);
  const allHtfCisds: IctCisd[] = HTF_LIST.flatMap((tf) => byTimeframe[tf].cisds).sort(
    (a, b) => b.epoch - a.epoch,
  );
  const latestBosMss =
    allHtfShifts.find((s) => s.direction === dominantBias) ?? allHtfShifts[0] ?? null;
  const latestCisd =
    allHtfCisds.find((c) => c.direction === dominantBias) ?? allHtfCisds[0] ?? null;

  // External & Internal Liquidity Targets
  const spot =
    livePrice ??
    byTimeframe['1m'].swings[byTimeframe['1m'].swings.length - 1]?.price ??
    null;

  const externalLiquidityTargets: HtfBiasAnalysis['externalLiquidityTargets'] = [];
  if (referenceLevels.pwh !== null && referenceLevels.pwh !== undefined) {
    externalLiquidityTargets.push({
      label: 'Prev Week High (PWH)',
      price: referenceLevels.pwh,
      side: 'BSL',
      timeframe: '1w',
    });
  }
  if (referenceLevels.pwl !== null && referenceLevels.pwl !== undefined) {
    externalLiquidityTargets.push({
      label: 'Prev Week Low (PWL)',
      price: referenceLevels.pwl,
      side: 'SSL',
      timeframe: '1w',
    });
  }
  if (referenceLevels.pdh !== null && referenceLevels.pdh !== undefined) {
    externalLiquidityTargets.push({
      label: 'Prev Day High (PDH)',
      price: referenceLevels.pdh,
      side: 'BSL',
      timeframe: '1d',
    });
  }
  if (referenceLevels.pdl !== null && referenceLevels.pdl !== undefined) {
    externalLiquidityTargets.push({
      label: 'Prev Day Low (PDL)',
      price: referenceLevels.pdl,
      side: 'SSL',
      timeframe: '1d',
    });
  }
  for (const tf of ['4h', '1h'] as ChartInterval[]) {
    for (const p of byTimeframe[tf].bslLevels.slice(0, 2)) {
      externalLiquidityTargets.push({
        label: `${tf.toUpperCase()} BSL`,
        price: p,
        side: 'BSL',
        timeframe: tf,
      });
    }
    for (const p of byTimeframe[tf].sslLevels.slice(0, 2)) {
      externalLiquidityTargets.push({
        label: `${tf.toUpperCase()} SSL`,
        price: p,
        side: 'SSL',
        timeframe: tf,
      });
    }
  }

  const internalLiquidityTargets: HtfBiasAnalysis['internalLiquidityTargets'] = [];
  for (const tf of ['4h', '1h', '15m'] as ChartInterval[]) {
    for (const eq of byTimeframe[tf].equalLevels.filter((e) => !e.swept).slice(0, 2)) {
      internalLiquidityTargets.push({
        label: `${tf.toUpperCase()} ${eq.type}`,
        price: eq.price,
        side: eq.type === 'EQH' ? 'BSL' : 'SSL',
        timeframe: tf,
      });
    }
    for (const p of byTimeframe['15m'].bslLevels.slice(0, 1)) {
      internalLiquidityTargets.push({
        label: '15M Internal BSL',
        price: p,
        side: 'BSL',
        timeframe: '15m',
      });
    }
    for (const p of byTimeframe['15m'].sslLevels.slice(0, 1)) {
      internalLiquidityTargets.push({
        label: '15M Internal SSL',
        price: p,
        side: 'SSL',
        timeframe: '15m',
      });
    }
  }

  // Market Phase (based on 4H & 1H behavior inside dealing range)
  const marketPhase: MarketPhase =
    dominantBias === 'NEUTRAL'
      ? 'CONSOLIDATION'
      : inferTimeframePhase(byTimeframe['4h'].closedCount >= 12 ? byTimeframe['4h'] : byTimeframe['1h'], dominantBias);

  // Nearest Meaningful Draw on Liquidity (DOL)
  let nearestDrawOnLiquidity: DrawOnLiquidity = {
    direction: dominantBias,
    targetPrice: null,
    label: 'Awaiting clear HTF Draw on Liquidity',
    timeframe: '4h',
    distancePoints: null,
    phase: marketPhase,
    explanation: 'Insufficient HTF directional consensus to project a clear Draw on Liquidity.',
  };

  if (dominantBias !== 'NEUTRAL' && spot !== null) {
    const desiredSide = dominantBias === 'BULLISH' ? 'BSL' : 'SSL';
    const directionalPools = [...externalLiquidityTargets, ...internalLiquidityTargets]
      .filter((t) =>
        t.side === desiredSide &&
        (dominantBias === 'BULLISH' ? t.price > spot : t.price < spot),
      )
      .sort((a, b) => Math.abs(a.price - spot) - Math.abs(b.price - spot));

    const chosen = directionalPools[0];
    if (chosen) {
      const dist = Math.abs(chosen.price - spot);
      nearestDrawOnLiquidity = {
        direction: dominantBias,
        targetPrice: chosen.price,
        label: chosen.label,
        timeframe: chosen.timeframe,
        distancePoints: Number(dist.toFixed(2)),
        phase: marketPhase,
        explanation: `${chosen.label} at ${chosen.price.toFixed(2)} (${dist.toFixed(2)} pts ${dominantBias === 'BULLISH' ? 'above' : 'below'} spot) is the primary ${dominantBias} Draw on Liquidity while HTF is in ${marketPhase.toLowerCase()}.`,
      };
    }
  }

  // Overall Structural & Narrative Explanation
  const b1w = timeframeBreakdowns.find((b) => b.timeframe === '1w')!;
  const b1d = timeframeBreakdowns.find((b) => b.timeframe === '1d')!;
  const b4h = timeframeBreakdowns.find((b) => b.timeframe === '4h')!;
  const b1h = timeframeBreakdowns.find((b) => b.timeframe === '1h')!;

  const narrativeExplanation =
    dominantBias === 'NEUTRAL'
      ? `Higher timeframes are mixed/conflicting (${votedNotes.join(' · ') || 'insufficient HTF candles'}). Capital preservation rule: stand aside until 1W/1D/4H/1H establish a clear dominant narrative.`
      : `Dominant HTF Bias is ${dominantBias} (${marketPhase}). 1W Macro: ${b1w.bias}; 1D Structure: ${b1d.bias} (${b1d.premiumDiscount}); 4H POI context: ${b4h.bias} (${b4h.importantFvgsCount} FVGs, ${b4h.importantObsCount} OBs); 1H Refined: ${b1h.bias}. ${nearestDrawOnLiquidity.targetPrice !== null ? `Primary Draw on Liquidity: ${nearestDrawOnLiquidity.label} at ${nearestDrawOnLiquidity.targetPrice.toFixed(2)}.` : ''}`;

  const currentStructure =
    byTimeframe['4h'].closedCount >= 12
      ? `4H ${byTimeframe['4h'].trendStructure} · 1D ${byTimeframe['1d'].trendStructure}`
      : byTimeframe['1h'].trendStructure;

  const summary =
    votedNotes.length > 0
      ? `Top-Down HTF (${dominantBias} · ${marketPhase}): ${votedNotes.join(' · ')}`
      : 'Collecting higher-timeframe closed structure.';

  return {
    dominantBias,
    marketPhase,
    currentStructure,
    latestBosMss,
    latestCisd,
    externalLiquidityTargets,
    internalLiquidityTargets,
    premiumDiscountZone,
    activeDealingRange,
    importantFvgs,
    importantOrderBlocks,
    fvgObConfluences,
    nearestDrawOnLiquidity,
    timeframeBreakdowns,
    narrativeExplanation,
    summary,
  };
}
