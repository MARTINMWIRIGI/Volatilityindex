import type {
  AlertConfig,
  AlertEventRecord,
  AlertTriggerType,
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
  cooldownSeconds: 90,
  approachingLiquidityAtr: 0.45,
  triggers: {
    APPROACHING_LIQUIDITY: true,
    LIQUIDITY_SWEEP: true,
    MSS_CHOCH: true,
    DISPLACEMENT: true,
    FVG_DETECTED: true,
    ENTERING_OTE: true,
    BULLISH_SETUP_READY: true,
    BEARISH_SETUP_READY: true,
    ENTRY_CONFIRMATION: true,
    SETUP_INVALIDATED: true,
    TARGET_REACHED: true,
  },
};

export function formatIctAlertMessage(params: {
  bias: string;
  direction: string;
  confluenceScore: number;
  entryZoneText: string;
  stopText: string;
  targetText: string;
  rrText: string;
  alignmentText: string;
  htfBasisText?: string;
  ltfTriggerText?: string;
}): string {
  const lines = [
    'VOLATILITY 100 (1s) — ICT SETUP',
    `Bias: ${params.bias}`,
    `Direction: ${params.direction}`,
    `Confluence Score: ${params.confluenceScore}/100`,
  ];
  if (params.htfBasisText) lines.push(`HTF Basis: ${params.htfBasisText}`);
  if (params.ltfTriggerText) lines.push(`LTF Trigger: ${params.ltfTriggerText}`);
  lines.push(
    `Entry Zone (OTE): ${params.entryZoneText}`,
    `Stop / Invalidation: ${params.stopText}`,
    `Target: ${params.targetText}`,
    `Estimated R:R: ${params.rrText}`,
    `Timeframe Alignment: ${params.alignmentText}`,
  );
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
    osc.frequency.setValueAtTime(784, now); // G5
    osc.frequency.setValueAtTime(1046.5, now + 0.09); // C6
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
    requireInteraction: record.category === 'LTF_ENTRY',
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
    if (this.seenKeys.size > 400) {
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
} {
  const htfOrder: ChartInterval[] = ['4h', '1h', '30m', '15m'];
  const alignedHtf = htfOrder.filter(
    (tf) => mtf.htfBias !== 'NEUTRAL' && mtf.byTimeframe[tf].bias === mtf.htfBias,
  );

  // Look for active POI (FVG / OB / Fib OTE) on 15m, 30m, 1h, or 4h matching HTF bias
  let htfAnchorTf: ChartInterval = alignedHtf[alignedHtf.length - 1] ?? '15m';
  const poiTags: string[] = [];

  for (const tf of ['15m', '30m', '1h', '4h'] as ChartInterval[]) {
    const snap = mtf.byTimeframe[tf];
    if (mtf.htfBias === 'NEUTRAL') continue;
    const hasFvg = snap.fvgs.some((f) => f.direction === mtf.htfBias && f.status !== 'FILLED');
    const hasOb = snap.orderBlocks.some((o) => o.direction === mtf.htfBias && o.status !== 'INVALIDATED');
    const hasOte = Boolean(snap.fibOte && snap.fibOte.direction === mtf.htfBias);
    if (hasFvg || hasOb || hasOte) {
      htfAnchorTf = tf;
      const parts = [hasFvg ? 'FVG' : null, hasOb ? 'OB' : null, hasOte ? 'OTE' : null]
        .filter(Boolean)
        .join('/');
      poiTags.push(`${tf.toUpperCase()} ${parts}`);
    }
  }

  const tfList = alignedHtf.length > 0 ? alignedHtf.map((t) => t.toUpperCase()).join('/') : 'HTF';
  const poiNote = poiTags.length > 0 ? ` (${poiTags.slice(0, 2).join(', ')})` : '';
  return {
    summary: `${tfList} ${mtf.htfBias}${poiNote}`,
    hasHtfSetup: mtf.htfBias !== 'NEUTRAL' && alignedHtf.length >= 2 && poiTags.length > 0,
    htfAnchorTf,
  };
}

export function evaluateAlertTriggers(params: {
  config: AlertConfig;
  deduplicator: AlertDeduplicator;
  mtf: MtfIctSnapshot;
  mtfSignal: MtfSignalEvaluation;
  prevDecision: string | null;
  livePrice: number | null;
  nowMs?: number;
}): AlertEventRecord[] {
  const {
    config,
    deduplicator,
    mtf,
    mtfSignal,
    prevDecision,
    livePrice,
    nowMs = Date.now(),
  } = params;

  if (!config.enabled || livePrice === null) return [];

  const events: AlertEventRecord[] = [];
  const tf1m = mtf.byTimeframe['1m'];
  const tf5m = mtf.byTimeframe['5m'];
  const atr = Math.max(0.25, tf1m.atr14 || 1);

  const entryZoneText = mtfSignal.entryZone
    ? `${mtfSignal.entryZone.low.toFixed(2)}–${mtfSignal.entryZone.high.toFixed(2)}`
    : 'N/A';
  const stopText = mtfSignal.stopLoss !== null ? mtfSignal.stopLoss.toFixed(2) : 'N/A';
  const targetText = mtfSignal.target1 !== null ? mtfSignal.target1.toFixed(2) : 'N/A';
  const rrText = mtfSignal.riskRewardRatio !== null ? `1:${mtfSignal.riskRewardRatio}` : 'N/A';

  const htfBasis = buildHtfBasisSummary(mtf);

  const makeAlert = (
    triggerType: AlertTriggerType,
    dedupKey: string,
    title: string,
    timeframe: ChartInterval,
    options?: {
      category?: AlertEventRecord['category'];
      htfBasisSummary?: string;
      ltfTriggerSummary?: string;
      extraNote?: string;
    },
  ) => {
    if (!config.triggers[triggerType]) return;
    if (!deduplicator.canEmit(dedupKey, config.cooldownSeconds, nowMs)) return;

    const body = formatIctAlertMessage({
      bias: `${mtf.htfBias}${options?.extraNote ? ` (${options.extraNote})` : ''}`,
      direction: mtfSignal.decision !== 'WAIT / NO TRADE' ? mtfSignal.decision : mtfSignal.direction,
      confluenceScore: mtfSignal.confluenceScore,
      entryZoneText,
      stopText,
      targetText,
      rrText,
      alignmentText: mtfSignal.timeframeAlignment,
      htfBasisText: options?.htfBasisSummary,
      ltfTriggerText: options?.ltfTriggerSummary,
    });

    events.push({
      id: `alt-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
      dedupKey,
      triggerType,
      category: options?.category ?? 'ICT_EVENT',
      title,
      message: body,
      htfBasisSummary: options?.htfBasisSummary,
      ltfTriggerSummary: options?.ltfTriggerSummary,
      bias: mtf.htfBias,
      direction: mtfSignal.direction,
      confluenceScore: mtfSignal.confluenceScore,
      timeframe,
      price: livePrice,
      createdAtMs: nowMs,
      acknowledged: false,
    });
  };

  // A. Higher-Timeframe (15m / 1h / 4h) Setup Basis Forming
  if (htfBasis.hasHtfSetup) {
    const setupTrigger: AlertTriggerType =
      mtf.htfBias === 'BULLISH' ? 'BULLISH_SETUP_READY' : 'BEARISH_SETUP_READY';
    const htfAnchorFvg = mtf.byTimeframe[htfBasis.htfAnchorTf].fvgs.find(
      (f) => f.direction === mtf.htfBias && f.status !== 'FILLED',
    );
    const htfKey = `htf-basis-${htfBasis.htfAnchorTf}-${mtf.htfBias}-${htfAnchorFvg?.createdEpoch ?? Math.floor(nowMs / 900000)}`;
    makeAlert(
      setupTrigger,
      htfKey,
      `HTF SETUP BASIS (${htfBasis.htfAnchorTf.toUpperCase()}): ${mtf.htfBias}`,
      htfBasis.htfAnchorTf,
      {
        category: 'HTF_SETUP',
        htfBasisSummary: htfBasis.summary,
        ltfTriggerSummary: 'Monitoring 1m/5m for pullback & entry trigger',
        extraNote: `HTF ${htfBasis.htfAnchorTf.toUpperCase()} Setup`,
      },
    );
  }

  // B. Lower-Timeframe (1m / 5m) Entries Backed by HTF Setup Basis
  if (mtfSignal.decision === 'ENTER UP') {
    makeAlert(
      'BULLISH_SETUP_READY',
      `bull-ready-${mtfSignal.id}`,
      `LTF ENTRY: ENTER UP (${htfBasis.summary})`,
      '1m',
      {
        category: 'LTF_ENTRY',
        htfBasisSummary: htfBasis.summary,
        ltfTriggerSummary: `1m/5m ENTER UP · ${mtfSignal.entryZone?.label ?? 'Confirmed POI'}`,
        extraNote: 'ENTER UP',
      },
    );
    if (prevDecision !== 'ENTER UP') {
      makeAlert(
        'ENTRY_CONFIRMATION',
        `entry-up-${mtfSignal.id}-${Math.floor(nowMs / 60000)}`,
        `PUSH ENTRY: ENTER UP @ ${livePrice.toFixed(2)}`,
        '1m',
        {
          category: 'LTF_ENTRY',
          htfBasisSummary: htfBasis.summary,
          ltfTriggerSummary: `1m Entry Confirmed from ${htfBasis.htfAnchorTf.toUpperCase()} basis`,
          extraNote: 'LTF Entry Confirmed',
        },
      );
    }
  } else if (mtfSignal.decision === 'ENTER DOWN') {
    makeAlert(
      'BEARISH_SETUP_READY',
      `bear-ready-${mtfSignal.id}`,
      `LTF ENTRY: ENTER DOWN (${htfBasis.summary})`,
      '1m',
      {
        category: 'LTF_ENTRY',
        htfBasisSummary: htfBasis.summary,
        ltfTriggerSummary: `1m/5m ENTER DOWN · ${mtfSignal.entryZone?.label ?? 'Confirmed POI'}`,
        extraNote: 'ENTER DOWN',
      },
    );
    if (prevDecision !== 'ENTER DOWN') {
      makeAlert(
        'ENTRY_CONFIRMATION',
        `entry-down-${mtfSignal.id}-${Math.floor(nowMs / 60000)}`,
        `PUSH ENTRY: ENTER DOWN @ ${livePrice.toFixed(2)}`,
        '1m',
        {
          category: 'LTF_ENTRY',
          htfBasisSummary: htfBasis.summary,
          ltfTriggerSummary: `1m Entry Confirmed from ${htfBasis.htfAnchorTf.toUpperCase()} basis`,
          extraNote: 'LTF Entry Confirmed',
        },
      );
    }
  }

  // C. Lower-Timeframe (1m / 5m) MSS/CHOCH & OTE Entry Alignment with Active HTF Bias
  const latestLtfShift = [...tf1m.structureShifts, ...tf5m.structureShifts]
    .filter((sh) => sh.direction === mtf.htfBias && (sh.kind === 'MSS' || sh.kind === 'CHOCH'))
    .sort((a, b) => b.epoch - a.epoch)[0];

  if (latestLtfShift && mtf.htfBias !== 'NEUTRAL') {
    const ltfTf = latestLtfShift.timeframe ?? '1m';
    const barsAgo = (mtf.byTimeframe[ltfTf].closedCount ?? 0) - latestLtfShift.barIndex;
    if (barsAgo <= 2) {
      makeAlert(
        'MSS_CHOCH',
        `ltf-shift-basis-${latestLtfShift.id}`,
        `LTF ${ltfTf.toUpperCase()} ${latestLtfShift.kind} Aligned w/ ${htfBasis.htfAnchorTf.toUpperCase()}`,
        ltfTf,
        {
          category: 'LTF_ENTRY',
          htfBasisSummary: htfBasis.summary,
          ltfTriggerSummary: `${ltfTf.toUpperCase()} ${latestLtfShift.direction} ${latestLtfShift.kind} @ ${latestLtfShift.brokenLevel.toFixed(2)}`,
          extraNote: `${ltfTf.toUpperCase()} ${latestLtfShift.kind}`,
        },
      );
    }
  }

  // D. Approaching Liquidity (BSL / SSL / PDH / PDL)
  const keyLiqLevels: { label: string; price: number }[] = [
    ...(tf1m.bslLevels[0] ? [{ label: '1m BSL', price: tf1m.bslLevels[0] }] : []),
    ...(tf1m.sslLevels[0] ? [{ label: '1m SSL', price: tf1m.sslLevels[0] }] : []),
    ...(mtf.referenceLevels.pdh ? [{ label: 'PDH', price: mtf.referenceLevels.pdh }] : []),
    ...(mtf.referenceLevels.pdl ? [{ label: 'PDL', price: mtf.referenceLevels.pdl }] : []),
  ];
  for (const lvl of keyLiqLevels) {
    if (Math.abs(livePrice - lvl.price) <= atr * config.approachingLiquidityAtr) {
      makeAlert(
        'APPROACHING_LIQUIDITY',
        `app-liq-${lvl.label}-${lvl.price.toFixed(1)}`,
        `Approaching ${lvl.label} (${lvl.price.toFixed(2)})`,
        '1m',
        { extraNote: `Near ${lvl.label}`, htfBasisSummary: htfBasis.summary },
      );
    }
  }

  // E. Latest Liquidity Sweep (closed 1m/5m)
  const latestSweep = mtf.allSweeps[0];
  if (latestSweep && (latestSweep.timeframe === '1m' || latestSweep.timeframe === '5m')) {
    makeAlert(
      'LIQUIDITY_SWEEP',
      `sweep-${latestSweep.id}`,
      `${latestSweep.timeframe.toUpperCase()} ${latestSweep.sweepType.replace('_', ' ')} Confirmed`,
      latestSweep.timeframe ?? '1m',
      {
        category: latestSweep.direction === mtf.htfBias ? 'LTF_ENTRY' : 'ICT_EVENT',
        htfBasisSummary: htfBasis.summary,
        ltfTriggerSummary: latestSweep.sourceLabel,
        extraNote: latestSweep.sourceLabel,
      },
    );
  }

  // F. Displacement (1m)
  const latestDisp = tf1m.displacements[tf1m.displacements.length - 1];
  if (latestDisp && tf1m.closedCount - latestDisp.barIndex <= 2) {
    makeAlert(
      'DISPLACEMENT',
      `disp-${latestDisp.id}`,
      `1m ${latestDisp.direction} Displacement (${latestDisp.atrMultiple.toFixed(1)}x ATR)`,
      '1m',
      { extraNote: 'Displacement', htfBasisSummary: htfBasis.summary },
    );
  }

  // G. FVG Detected (1m / 5m)
  const latestFvg = tf1m.fvgs[tf1m.fvgs.length - 1];
  if (latestFvg && latestFvg.status === 'UNMITIGATED' && tf1m.closedCount - latestFvg.createdBarIndex <= 3) {
    makeAlert(
      'FVG_DETECTED',
      `fvg-${latestFvg.id}`,
      `1m ${latestFvg.direction} FVG (${latestFvg.low.toFixed(2)}–${latestFvg.high.toFixed(2)})`,
      '1m',
      {
        category: latestFvg.direction === mtf.htfBias ? 'LTF_ENTRY' : 'ICT_EVENT',
        htfBasisSummary: htfBasis.summary,
        ltfTriggerSummary: `1m ${latestFvg.direction} FVG created`,
        extraNote: 'FVG POI',
      },
    );
  }

  // H. Entering OTE Zone (62%-79%)
  if (mtfSignal.activeFibOte?.priceInOte) {
    makeAlert(
      'ENTERING_OTE',
      `ote-${mtfSignal.activeFibOte.id}`,
      `Spot in ${mtfSignal.activeFibOte.timeframe.toUpperCase()} Fib OTE (62%–79%)`,
      mtfSignal.activeFibOte.timeframe,
      {
        category:
          mtfSignal.activeFibOte.timeframe === '1m' || mtfSignal.activeFibOte.timeframe === '5m'
            ? 'LTF_ENTRY'
            : 'HTF_SETUP',
        htfBasisSummary: htfBasis.summary,
        ltfTriggerSummary: `Retraced into ${mtfSignal.activeFibOte.timeframe.toUpperCase()} 62%–79% OTE`,
        extraNote: 'Inside OTE Zone',
      },
    );
  }

  // I. Setup Invalidated
  if (
    mtfSignal.stopLoss !== null &&
    ((mtfSignal.direction === 'UP' && livePrice <= mtfSignal.stopLoss) ||
      (mtfSignal.direction === 'DOWN' && livePrice >= mtfSignal.stopLoss))
  ) {
    makeAlert(
      'SETUP_INVALIDATED',
      `inv-${mtfSignal.id}-${mtfSignal.stopLoss.toFixed(2)}`,
      `Setup Invalidated (${mtfSignal.stopLoss.toFixed(2)} breached)`,
      '1m',
      { extraNote: 'Invalidated' },
    );
  }

  // J. Target Reached
  if (
    mtfSignal.target1 !== null &&
    ((mtfSignal.direction === 'UP' && livePrice >= mtfSignal.target1) ||
      (mtfSignal.direction === 'DOWN' && livePrice <= mtfSignal.target1))
  ) {
    makeAlert(
      'TARGET_REACHED',
      `tp1-${mtfSignal.id}-${mtfSignal.target1.toFixed(2)}`,
      `Target 1 Reached (${mtfSignal.target1.toFixed(2)})`,
      '1m',
      { extraNote: 'Target 1 Hit' },
    );
  }

  return events;
}
