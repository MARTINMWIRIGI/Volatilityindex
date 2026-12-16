import type {
  AlertConfig,
  AlertEventRecord,
  AlertTriggerType,
  CoordinatedAlertStage,
  ExactTradePlan,
  MtfIctSnapshot,
  MtfSignalEvaluation,
} from '../types/ict';
import type { ChartInterval } from '../types/trading';

export const DEFAULT_ALERT_CONFIG: AlertConfig = {
  enabled: true,
  browserNotificationsEnabled: true,
  serviceWorkerRelayEnabled: true,
  soundEnabled: false,
  vibrationEnabled: false,
  cooldownSeconds: 120,
  approachingLiquidityAtr: 0.6,
  triggers: {
    // Primary Coordinated 6-Stage Pipeline (A–F)
    HTF_ANALYSIS_COMPLETED: true,
    APPROACHING_HTF_POI: true,
    LTF_SETUP_DEVELOPING: true,
    ENTRY_CONFIRMED: true,
    ENTRY_MISSED_EXPIRED: true,
    SETUP_INVALIDATED: true,
    // Compatibility toggles kept false/synced to prevent random uncoordinated alerts
    APPROACHING_LIQUIDITY: false,
    LIQUIDITY_SWEEP: false,
    MSS_CHOCH: false,
    DISPLACEMENT: false,
    FVG_DETECTED: false,
    ENTERING_OTE: false,
    BULLISH_SETUP_READY: true,
    BEARISH_SETUP_READY: true,
    ENTRY_CONFIRMATION: true,
    TARGET_REACHED: true,
  },
};

export function formatIctAlertMessage(params: {
  stageLabel?: string;
  bias: string;
  direction: string;
  confluenceScore: number;
  entryZoneText: string;
  preferredEntryText?: string;
  stopText: string;
  targetText: string;
  rrText: string;
  alignmentText: string;
  htfBasisText?: string;
  ltfTriggerText?: string;
  reasoningText?: string;
}): string {
  const lines = [
    params.stageLabel
      ? `VOLATILITY 100 (1s) — ${params.stageLabel}`
      : 'VOLATILITY 100 (1s) — ICT SETUP',
    `Bias: ${params.bias}`,
    `Decision: ${params.direction}`,
    `Confluence Score: ${params.confluenceScore}/100`,
  ];
  if (params.htfBasisText) lines.push(`HTF Basis: ${params.htfBasisText}`);
  if (params.ltfTriggerText) lines.push(`LTF Execution: ${params.ltfTriggerText}`);
  lines.push(
    `Entry Zone: ${params.entryZoneText}${params.preferredEntryText ? ` (Pref: ${params.preferredEntryText})` : ''}`,
    `Stop / Invalidation: ${params.stopText}`,
    `Targets: ${params.targetText}`,
    `Risk:Reward: ${params.rrText}`,
    `Timeframe Alignment: ${params.alignmentText}`,
  );
  if (params.reasoningText) lines.push(`Reasoning: ${params.reasoningText}`);
  return lines.join('\n');
}

export function playAlertChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(784, now);
    osc.frequency.setValueAtTime(1046.5, now + 0.09);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.34);
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 450);
  } catch {
    // Audio playback blocked before user gesture
  }
}

export function triggerDeviceVibration(): void {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate([120, 60, 120]);
    } catch {
      // Ignore vibration errors
    }
  }
}

export async function requestBrowserNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export async function dispatchSystemNotification(
  record: AlertEventRecord,
  useServiceWorkerRelay: boolean,
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const options: NotificationOptions = {
    body: record.message,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: record.dedupKey,
    requireInteraction: record.stage === 'ENTRY_CONFIRMED' || record.category === 'LTF_ENTRY',
    data: { url: '/', alertId: record.id },
  };

  try {
    if (useServiceWorkerRelay && 'serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(record.title, options);
        return true;
      }
    }
    new Notification(record.title, options);
    return true;
  } catch {
    return false;
  }
}

export class AlertDeduplicator {
  private seenKeys = new Map<string, number>();

  public canEmit(dedupKey: string, cooldownSeconds: number, nowMs = Date.now()): boolean {
    const prev = this.seenKeys.get(dedupKey);
    if (prev !== undefined && nowMs - prev < cooldownSeconds * 1000) {
      return false;
    }
    this.seenKeys.set(dedupKey, nowMs);
    if (this.seenKeys.size > 500) {
      const oldestKey = this.seenKeys.keys().next().value;
      if (oldestKey) this.seenKeys.delete(oldestKey);
    }
    return true;
  }
}

function buildHtfBasisSummary(mtf: MtfIctSnapshot): {
  summary: string;
  hasHtfSetup: boolean;
  htfAnchorTf: ChartInterval;
  nearestPoiZone: { low: number; high: number; label: string; timeframe: ChartInterval } | null;
} {
  const htfOrder: ChartInterval[] = ['1w', '1d', '4h', '1h'];
  const dominant = mtf.htfBias;
  const alignedHtf = htfOrder.filter(
    (tf) => dominant !== 'NEUTRAL' && mtf.byTimeframe[tf].bias === dominant,
  );

  let htfAnchorTf: ChartInterval = alignedHtf[alignedHtf.length - 1] ?? '1h';
  let nearestPoiZone: { low: number; high: number; label: string; timeframe: ChartInterval } | null =
    null;

  if (dominant !== 'NEUTRAL') {
    const conf = mtf.htfAnalysis.fvgObConfluences.find((c) => c.direction === dominant);
    if (conf) {
      htfAnchorTf = conf.timeframe;
      nearestPoiZone = {
        low: conf.low,
        high: conf.high,
        label: `${conf.timeframe.toUpperCase()} FVG+OB`,
        timeframe: conf.timeframe,
      };
    } else {
      const ob = mtf.htfAnalysis.importantOrderBlocks.find((o) => o.direction === dominant);
      const fvg = mtf.htfAnalysis.importantFvgs.find((f) => f.direction === dominant);
      if (ob) {
        htfAnchorTf = ob.timeframe ?? '1h';
        nearestPoiZone = {
          low: ob.low,
          high: ob.high,
          label: `${htfAnchorTf.toUpperCase()} OB`,
          timeframe: htfAnchorTf,
        };
      } else if (fvg) {
        htfAnchorTf = fvg.timeframe ?? '1h';
        nearestPoiZone = {
          low: fvg.low,
          high: fvg.high,
          label: `${htfAnchorTf.toUpperCase()} FVG`,
          timeframe: htfAnchorTf,
        };
      }
    }
  }

  const tfList = alignedHtf.length > 0 ? alignedHtf.map((t) => t.toUpperCase()).join('/') : 'HTF';
  const phase = mtf.htfAnalysis.marketPhase;
  return {
    summary: `${tfList} ${dominant} (${phase})${nearestPoiZone ? ` · ${nearestPoiZone.label}` : ''}`,
    hasHtfSetup: dominant !== 'NEUTRAL' && (alignedHtf.length >= 2 || nearestPoiZone !== null),
    htfAnchorTf,
    nearestPoiZone,
  };
}

function formatPlanFields(mtfSignal: MtfSignalEvaluation) {
  const p: ExactTradePlan | null = mtfSignal.tradePlan;
  if (p) {
    const targets = [
      `T1 ${p.target1.toFixed(2)}`,
      p.target2 !== null ? `T2 ${p.target2.toFixed(2)}` : null,
      p.target3 !== null ? `T3 ${p.target3.toFixed(2)}` : null,
    ]
      .filter(Boolean)
      .join(' / ');
    return {
      entryZoneText: `${p.entryZoneMin.toFixed(2)}–${p.entryZoneMax.toFixed(2)}`,
      preferredEntryText: p.preferredEntry.toFixed(2),
      stopText: `${p.stopLoss.toFixed(2)} (Inv ${p.structuralInvalidationLevel.toFixed(2)})`,
      targetText: targets,
      rrText: `1:${p.rrTarget1} pref (zone 1:${p.rrAtZoneMin}–1:${p.rrAtZoneMax})`,
    };
  }
  return {
    entryZoneText: mtfSignal.entryZone
      ? `${mtfSignal.entryZone.low.toFixed(2)}–${mtfSignal.entryZone.high.toFixed(2)}`
      : 'Waiting LTF zone',
    preferredEntryText: mtfSignal.entryZone ? mtfSignal.entryZone.midpoint.toFixed(2) : undefined,
    stopText: mtfSignal.stopLoss !== null ? mtfSignal.stopLoss.toFixed(2) : 'N/A',
    targetText: mtfSignal.target1 !== null ? mtfSignal.target1.toFixed(2) : 'N/A',
    rrText: mtfSignal.riskRewardRatio !== null ? `1:${mtfSignal.riskRewardRatio}` : 'N/A',
  };
}

export function evaluateAlertTriggers(params: {
  config: AlertConfig;
  deduplicator: AlertDeduplicator;
  mtf: MtfIctSnapshot;
  mtfSignal: MtfSignalEvaluation;
  prevDecision: string | null;
  prevSignal?: MtfSignalEvaluation | null;
  prevHtfBias?: string | null;
  livePrice: number | null;
  nowMs?: number;
}): AlertEventRecord[] {
  const {
    config,
    deduplicator,
    mtf,
    mtfSignal,
    prevDecision,
    prevSignal,
    prevHtfBias,
    livePrice,
    nowMs = Date.now(),
  } = params;

  if (!config.enabled || livePrice === null) return [];

  const events: AlertEventRecord[] = [];
  const tf1m = mtf.byTimeframe['1m'];
  const tf5m = mtf.byTimeframe['5m'];
  const tf15m = mtf.byTimeframe['15m'];
  const atr15 = Math.max(0.5, tf15m.atr14 || tf5m.atr14 || tf1m.atr14 || 1);
  const htfBasis = buildHtfBasisSummary(mtf);
  const planFields = formatPlanFields(mtfSignal);

  const emitStage = (
    stage: CoordinatedAlertStage,
    dedupKey: string,
    title: string,
    timeframe: ChartInterval,
    options?: {
      category?: AlertEventRecord['category'];
      ltfTriggerSummary?: string;
      reasoningText?: string;
      compatTriggers?: AlertTriggerType[];
    },
  ) => {
    const stageEnabled = config.triggers[stage];
    const compatEnabled = options?.compatTriggers?.some((k) => config.triggers[k]) ?? false;
    if (!stageEnabled && !compatEnabled) return;
    if (!deduplicator.canEmit(dedupKey, config.cooldownSeconds, nowMs)) return;

    const stageLabel = stage.replace(/_/g, ' ');
    const message = formatIctAlertMessage({
      stageLabel,
      bias: `${mtf.htfBias} · ${mtf.htfAnalysis.marketPhase}`,
      direction: mtfSignal.actionLabel,
      confluenceScore: mtfSignal.confluenceScore,
      entryZoneText: planFields.entryZoneText,
      preferredEntryText: planFields.preferredEntryText,
      stopText: planFields.stopText,
      targetText: planFields.targetText,
      rrText: planFields.rrText,
      alignmentText: mtfSignal.timeframeAlignment,
      htfBasisText: htfBasis.summary,
      ltfTriggerText: options?.ltfTriggerSummary ?? mtfSignal.ltfExecutionStatus,
      reasoningText: options?.reasoningText ?? mtfSignal.decisionReason,
    });

    events.push({
      id: `alt-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
      dedupKey,
      triggerType: stage,
      stage,
      category: options?.category ?? 'ICT_EVENT',
      title,
      message,
      htfBasisSummary: htfBasis.summary,
      ltfTriggerSummary: options?.ltfTriggerSummary ?? mtfSignal.ltfExecutionStatus,
      bias: mtf.htfBias,
      direction: mtfSignal.direction,
      confluenceScore: mtfSignal.confluenceScore,
      timeframe,
      price: livePrice,
      createdAtMs: nowMs,
      acknowledged: false,
    });
  };

  // STAGE A: HTF Analysis Completed / Bias Updated
  if (
    mtf.htfBias !== 'NEUTRAL' &&
    htfBasis.hasHtfSetup &&
    (prevHtfBias === undefined || prevHtfBias !== mtf.htfBias)
  ) {
    const bucketKey = Math.floor(nowMs / (15 * 60 * 1000));
    emitStage(
      'HTF_ANALYSIS_COMPLETED',
      `stage-a-${mtf.htfBias}-${mtf.htfAnalysis.marketPhase}-${bucketKey}`,
      `STAGE A · HTF ${mtf.htfBias} (${mtf.htfAnalysis.marketPhase})`,
      htfBasis.htfAnchorTf,
      {
        category: 'HTF_SETUP',
        ltfTriggerSummary: `DOL: ${mtf.htfAnalysis.nearestDrawOnLiquidity.label}`,
        reasoningText: mtf.htfAnalysis.narrativeExplanation,
      },
    );
  }

  // STAGE B: Price Approaching HTF POI (FVG, OB, FVG+OB Confluence, or Fib OTE)
  if (mtf.htfBias !== 'NEUTRAL') {
    const poi = htfBasis.nearestPoiZone;
    const ote = mtfSignal.activeFibOte ?? mtf.primaryFibOte;
    const nearPoi =
      poi !== null &&
      livePrice >= poi.low - atr15 * config.approachingLiquidityAtr &&
      livePrice <= poi.high + atr15 * config.approachingLiquidityAtr;
    const nearOte =
      ote !== null &&
      ote.direction === mtf.htfBias &&
      (ote.priceInOte ||
        (livePrice >= ote.oteLow - atr15 * 0.5 && livePrice <= ote.oteHigh + atr15 * 0.5));

    if (nearPoi || nearOte) {
      const label = nearPoi && poi ? poi.label : `${ote?.timeframe.toUpperCase() ?? '15M'} Fib OTE`;
      const rangeStr =
        nearPoi && poi
          ? `${poi.low.toFixed(2)}–${poi.high.toFixed(2)}`
          : ote
            ? `${ote.oteLow.toFixed(2)}–${ote.oteHigh.toFixed(2)}`
            : 'POI';
      emitStage(
        'APPROACHING_HTF_POI',
        `stage-b-${mtf.htfBias}-${label}-${rangeStr}`,
        `STAGE B · Approaching ${label} (${rangeStr})`,
        nearPoi && poi ? poi.timeframe : (ote?.timeframe ?? '15m'),
        {
          category: 'HTF_SETUP',
          ltfTriggerSummary: `Spot @ ${livePrice.toFixed(2)} testing ${label}; monitoring 5M/1M confirmation`,
          reasoningText: mtfSignal.nextExpectedSetup,
        },
      );
    }
  }

  // STAGE C: Lower-Timeframe Setup Developing (15M/5M/1M sweep/MSS/CISD aligned w/ HTF, not yet ENTER)
  if (mtf.htfBias !== 'NEUTRAL' && mtfSignal.primaryDecision !== 'ENTER') {
    const alignedLtfShift = [
      ...tf15m.structureShifts,
      ...tf5m.structureShifts,
      ...tf1m.structureShifts,
    ]
      .filter((sh) => sh.direction === mtf.htfBias && (sh.kind === 'MSS' || sh.kind === 'CHOCH'))
      .sort((a, b) => b.epoch - a.epoch)[0];
    const alignedLtfCisd = [...tf5m.cisds, ...tf1m.cisds]
      .filter((c) => c.direction === mtf.htfBias)
      .sort((a, b) => b.epoch - a.epoch)[0];
    const alignedLtfSweep = mtf.allSweeps.find(
      (s) => s.direction === mtf.htfBias && (s.timeframe === '1m' || s.timeframe === '5m' || s.timeframe === '15m'),
    );

    if (alignedLtfShift || alignedLtfCisd || alignedLtfSweep) {
      const sigId = alignedLtfShift?.id ?? alignedLtfCisd?.id ?? alignedLtfSweep?.id ?? 'ltf-dev';
      const tfUsed =
        alignedLtfShift?.timeframe ?? alignedLtfCisd?.timeframe ?? alignedLtfSweep?.timeframe ?? '5m';
      emitStage(
        'LTF_SETUP_DEVELOPING',
        `stage-c-${mtf.htfBias}-${sigId}`,
        `STAGE C · ${tfUsed.toUpperCase()} ${mtf.htfBias} Setup Developing`,
        tfUsed,
        {
          category: 'HTF_SETUP',
          ltfTriggerSummary:
            alignedLtfShift?.explanation ??
            alignedLtfCisd?.explanation ??
            alignedLtfSweep?.explanation ??
            'LTF liquidity reaction aligned with HTF bias',
          reasoningText: mtfSignal.decisionReason,
        },
      );
    }
  }

  // STAGE D: ENTRY CONFIRMED — strictly requires BOTH primaryDecision === 'ENTER' AND riskValidation.passed
  if (
    mtfSignal.primaryDecision === 'ENTER' &&
    mtfSignal.riskValidation.passed &&
    mtfSignal.tradePlan !== null
  ) {
    const dirTrigger: AlertTriggerType =
      mtfSignal.direction === 'UP' ? 'BULLISH_SETUP_READY' : 'BEARISH_SETUP_READY';
    const isFreshTransition = prevDecision !== mtfSignal.decision;
    const stageKey = isFreshTransition
      ? `stage-d-fresh-${mtfSignal.id}-${Math.floor(nowMs / 60000)}`
      : `stage-d-${mtfSignal.id}`;

    emitStage(
      'ENTRY_CONFIRMED',
      stageKey,
      `STAGE D · ${mtfSignal.actionLabel} CONFIRMED @ ${livePrice.toFixed(2)}`,
      '1m',
      {
        category: 'LTF_ENTRY',
        ltfTriggerSummary: `1M/5M ${mtfSignal.actionLabel} · ${mtfSignal.tradePlan.entrySourceLabel}`,
        reasoningText: mtfSignal.setupExplanation,
        compatTriggers: [dirTrigger, 'ENTRY_CONFIRMATION'],
      },
    );
  }

  // STAGE E: ENTRY MISSED OR EXPIRED (spot ran past TP1 without entry, or setup expired)
  const missedViaPlan = Boolean(
    mtfSignal.riskValidation.rejectionReasons.some((r) => /missed|extended|already passed/i.test(r)),
  );
  const expiredFromPrev = Boolean(
    prevSignal?.tradePlan &&
      mtfSignal.primaryDecision !== 'ENTER' &&
      ((prevSignal.tradePlan.direction === 'UP' && livePrice >= prevSignal.tradePlan.target1) ||
        (prevSignal.tradePlan.direction === 'DOWN' && livePrice <= prevSignal.tradePlan.target1) ||
        (mtf.byTimeframe['1m'].swings[mtf.byTimeframe['1m'].swings.length - 1]?.epoch ?? 0) >
          prevSignal.tradePlan.expiryEpoch),
  );

  if (missedViaPlan || expiredFromPrev) {
    const refId = prevSignal?.id ?? mtfSignal.id;
    emitStage(
      'ENTRY_MISSED_EXPIRED',
      `stage-e-${refId}`,
      `STAGE E · Entry Missed / Setup Expired`,
      '1m',
      {
        category: 'ICT_EVENT',
        ltfTriggerSummary: 'Price reached objective or setup validity window expired',
        reasoningText: mtfSignal.decisionReason,
      },
    );
  }

  // STAGE F: SETUP INVALIDATED (structural stop/invalidation breached)
  const activeStop =
    prevSignal?.tradePlan?.stopLoss ??
    prevSignal?.stopLoss ??
    mtfSignal.tradePlan?.stopLoss ??
    mtfSignal.stopLoss;
  const activeDir =
    prevSignal?.direction && prevSignal.direction !== 'NEUTRAL'
      ? prevSignal.direction
      : mtfSignal.direction;

  const stopBreached =
    activeStop !== null &&
    ((activeDir === 'UP' && livePrice <= activeStop) ||
      (activeDir === 'DOWN' && livePrice >= activeStop));

  if (stopBreached && activeStop !== null) {
    const refId = prevSignal?.id ?? mtfSignal.id;
    emitStage(
      'SETUP_INVALIDATED',
      `stage-f-${refId}-${activeStop.toFixed(2)}`,
      `STAGE F · Setup Invalidated (${activeStop.toFixed(2)} breached)`,
      '1m',
      {
        category: 'ICT_EVENT',
        ltfTriggerSummary: `Invalidation level ${activeStop.toFixed(2)} breached at ${livePrice.toFixed(2)}`,
        reasoningText: 'Structural invalidation violated. Stand aside until fresh structure develops.',
      },
    );
  }

  return events;
}
