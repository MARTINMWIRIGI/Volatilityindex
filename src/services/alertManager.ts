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
  browserNotificationsEnabled: false,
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
}): string {
  return [
    'VOLATILITY 100 (1s) — ICT SETUP',
    `Bias: ${params.bias}`,
    `Direction: ${params.direction}`,
    `Confluence Score: ${params.confluenceScore}/100`,
    `Entry Zone (OTE): ${params.entryZoneText}`,
    `Stop / Invalidation: ${params.stopText}`,
    `Target: ${params.targetText}`,
    `Estimated R:R: ${params.rrText}`,
    `Timeframe Alignment: ${params.alignmentText}`,
  ].join('\n');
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
  const atr = Math.max(0.25, tf1m.atr14 || 1);

  const entryZoneText = mtfSignal.entryZone
    ? `${mtfSignal.entryZone.low.toFixed(2)}–${mtfSignal.entryZone.high.toFixed(2)}`
    : 'N/A';
  const stopText = mtfSignal.stopLoss !== null ? mtfSignal.stopLoss.toFixed(2) : 'N/A';
  const targetText = mtfSignal.target1 !== null ? mtfSignal.target1.toFixed(2) : 'N/A';
  const rrText = mtfSignal.riskRewardRatio !== null ? `1:${mtfSignal.riskRewardRatio}` : 'N/A';

  const makeAlert = (
    triggerType: AlertTriggerType,
    dedupKey: string,
    title: string,
    timeframe: ChartInterval,
    extraNote?: string,
  ) => {
    if (!config.triggers[triggerType]) return;
    if (!deduplicator.canEmit(dedupKey, config.cooldownSeconds, nowMs)) return;

    const body = formatIctAlertMessage({
      bias: `${mtf.htfBias}${extraNote ? ` (${extraNote})` : ''}`,
      direction: mtfSignal.decision !== 'WAIT / NO TRADE' ? mtfSignal.decision : mtfSignal.direction,
      confluenceScore: mtfSignal.confluenceScore,
      entryZoneText,
      stopText,
      targetText,
      rrText,
      alignmentText: mtfSignal.timeframeAlignment,
    });

    events.push({
      id: `alt-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
      dedupKey,
      triggerType,
      title,
      message: body,
      bias: mtf.htfBias,
      direction: mtfSignal.direction,
      confluenceScore: mtfSignal.confluenceScore,
      timeframe,
      price: livePrice,
      createdAtMs: nowMs,
      acknowledged: false,
    });
  };

  // 1. Approaching Liquidity (BSL / SSL / PDH / PDL)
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
        `Near ${lvl.label}`,
      );
    }
  }

  // 2. Latest Liquidity Sweep (closed 1m/5m)
  const latestSweep = mtf.allSweeps[0];
  if (latestSweep && (latestSweep.timeframe === '1m' || latestSweep.timeframe === '5m')) {
    makeAlert(
      'LIQUIDITY_SWEEP',
      `sweep-${latestSweep.id}`,
      `${latestSweep.timeframe} ${latestSweep.sweepType.replace('_', ' ')} Confirmed`,
      latestSweep.timeframe ?? '1m',
      latestSweep.sourceLabel,
    );
  }

  // 3. MSS / CHOCH
  const latestShift = mtf.allStructureShifts[0];
  if (
    latestShift &&
    (latestShift.kind === 'MSS' || latestShift.kind === 'CHOCH') &&
    (latestShift.timeframe === '1m' || latestShift.timeframe === '5m')
  ) {
    makeAlert(
      'MSS_CHOCH',
      `shift-${latestShift.id}`,
      `${latestShift.timeframe} ${latestShift.direction} ${latestShift.kind}`,
      latestShift.timeframe ?? '1m',
      latestShift.kind,
    );
  }

  // 4. Displacement
  const latestDisp = tf1m.displacements[tf1m.displacements.length - 1];
  if (latestDisp && tf1m.closedCount - latestDisp.barIndex <= 2) {
    makeAlert(
      'DISPLACEMENT',
      `disp-${latestDisp.id}`,
      `1m ${latestDisp.direction} Displacement (${latestDisp.atrMultiple.toFixed(1)}x ATR)`,
      '1m',
      'Displacement',
    );
  }

  // 5. FVG Detected
  const latestFvg = tf1m.fvgs[tf1m.fvgs.length - 1];
  if (latestFvg && latestFvg.status === 'UNMITIGATED' && tf1m.closedCount - latestFvg.createdBarIndex <= 3) {
    makeAlert(
      'FVG_DETECTED',
      `fvg-${latestFvg.id}`,
      `New 1m ${latestFvg.direction} FVG (${latestFvg.low.toFixed(2)}–${latestFvg.high.toFixed(2)})`,
      '1m',
      'FVG POI',
    );
  }

  // 6. Entering OTE Zone
  if (mtfSignal.activeFibOte?.priceInOte) {
    makeAlert(
      'ENTERING_OTE',
      `ote-${mtfSignal.activeFibOte.id}`,
      `Spot Entered ${mtfSignal.activeFibOte.timeframe} Fib OTE (62%–79%)`,
      mtfSignal.activeFibOte.timeframe,
      'Inside OTE Zone',
    );
  }

  // 7/8/9. Bullish / Bearish Complete Setup & Entry Confirmation
  if (mtfSignal.decision === 'ENTER UP') {
    makeAlert(
      'BULLISH_SETUP_READY',
      `bull-ready-${mtfSignal.id}`,
      'VOLATILITY 100 (1s) — BULLISH ICT SETUP READY',
      '1m',
      'ENTER UP',
    );
    if (prevDecision !== 'ENTER UP') {
      makeAlert(
        'ENTRY_CONFIRMATION',
        `entry-up-${mtfSignal.id}-${Math.floor(nowMs / 60000)}`,
        'ENTRY CONFIRMATION: ENTER UP',
        '1m',
        'Entry Confirmed',
      );
    }
  } else if (mtfSignal.decision === 'ENTER DOWN') {
    makeAlert(
      'BEARISH_SETUP_READY',
      `bear-ready-${mtfSignal.id}`,
      'VOLATILITY 100 (1s) — BEARISH ICT SETUP READY',
      '1m',
      'ENTER DOWN',
    );
    if (prevDecision !== 'ENTER DOWN') {
      makeAlert(
        'ENTRY_CONFIRMATION',
        `entry-down-${mtfSignal.id}-${Math.floor(nowMs / 60000)}`,
        'ENTRY CONFIRMATION: ENTER DOWN',
        '1m',
        'Entry Confirmed',
      );
    }
  }

  // 10. Setup Invalidated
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
      'Invalidated',
    );
  }

  // 11. Target Reached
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
      'Target 1 Hit',
    );
  }

  return events;
}
