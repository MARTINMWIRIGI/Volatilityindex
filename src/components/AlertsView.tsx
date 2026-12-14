import { useState } from 'react';
import { Bell, BellRing, CheckCheck, Send, Trash2, Volume2 } from 'lucide-react';
import {
  formatIctAlertMessage,
  playAlertChime,
  requestBrowserNotificationPermission,
  triggerDeviceVibration,
} from '../services/alertManager';
import type { AlertConfig, AlertEventRecord, AlertTriggerType } from '../types/ict';
import { formatMsTimestamp, formatPrice } from '../utils/format';

interface AlertsViewProps {
  config: AlertConfig;
  onChange: (next: AlertConfig) => void;
  history: AlertEventRecord[];
  onAcknowledgeAll: () => void;
  onClearHistory: () => void;
  onEmitTestAlert: () => void;
}

const TRIGGER_LABELS: { key: AlertTriggerType; label: string; desc: string }[] = [
  { key: 'APPROACHING_LIQUIDITY', label: 'Approaching Liquidity', desc: 'Near BSL, SSL, PDH, or PDL' },
  { key: 'LIQUIDITY_SWEEP', label: 'Liquidity Sweep Confirmed', desc: 'Closed wick sweep & reclaim' },
  { key: 'MSS_CHOCH', label: 'MSS / CHOCH Shift', desc: 'Confirmed closed-bar structural break' },
  { key: 'DISPLACEMENT', label: 'Displacement Candle', desc: 'ATR-qualified expansion candle' },
  { key: 'FVG_DETECTED', label: 'Fair Value Gap Detected', desc: 'New 3-candle imbalance created' },
  { key: 'ENTERING_OTE', label: 'Price Entering OTE Zone', desc: 'Spot pulls into 62%–79% Fib zone' },
  { key: 'BULLISH_SETUP_READY', label: 'Complete Bullish Setup', desc: 'Full ENTER UP alignment' },
  { key: 'BEARISH_SETUP_READY', label: 'Complete Bearish Setup', desc: 'Full ENTER DOWN alignment' },
  { key: 'ENTRY_CONFIRMATION', label: 'Entry Confirmation', desc: 'Transition from WAIT into active entry' },
  { key: 'SETUP_INVALIDATED', label: 'Setup Invalidated', desc: 'Stop/invalidation level breached' },
  { key: 'TARGET_REACHED', label: 'Target Reached', desc: 'Opposing liquidity Target 1 hit' },
];

export function AlertsView({
  config,
  onChange,
  history,
  onAcknowledgeAll,
  onClearHistory,
  onEmitTestAlert,
}: AlertsViewProps) {
  const [permState, setPermState] = useState<string>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });

  const handleRequestPerm = async () => {
    const res = await requestBrowserNotificationPermission();
    setPermState(res);
    if (res === 'granted') {
      onChange({ ...config, browserNotificationsEnabled: true });
    }
  };

  const toggleTrigger = (key: AlertTriggerType) => {
    onChange({
      ...config,
      triggers: { ...config.triggers, [key]: !config.triggers[key] },
    });
  };

  const sampleTemplate = formatIctAlertMessage({
    bias: 'BEARISH',
    direction: 'ENTER DOWN',
    confluenceScore: 86,
    entryZoneText: '1842.10–1845.60',
    stopText: '1851.20',
    targetText: '1828.40',
    rrText: '1:2.1',
    alignmentText: '6/8 timeframes support BEARISH',
  });

  const hasPushManager = typeof window !== 'undefined' && 'PushManager' in window;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold text-slate-100">
            Alerts & Notifications Center
          </h1>
          <p className="text-xs text-slate-400">
            Configure deduplicated ICT triggers, browser/Service Worker notifications, audio chimes, and vibration.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (config.soundEnabled) playAlertChime();
              if (config.vibrationEnabled) triggerDeviceVibration();
              onEmitTestAlert();
            }}
            className="min-h-[40px] px-3 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Test Alert</span>
          </button>
        </div>
      </div>

      {/* Delivery Channels & Permission Card */}
      <section className="rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <BellRing className="w-4 h-4 text-sky-400" />
            <h2 className="text-sm font-semibold text-slate-100">Notification Channels & Permissions</h2>
          </div>

          <button
            type="button"
            onClick={() => onChange({ ...config, enabled: !config.enabled })}
            className={`min-h-[38px] px-3 rounded-lg border text-xs font-mono font-bold ${
              config.enabled
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                : 'border-slate-700 bg-[#09101D] text-slate-400'
            }`}
          >
            MASTER ALERTS: {config.enabled ? 'ENABLED' : 'PAUSED'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3 space-y-2">
            <div className="font-semibold text-slate-200">Browser Permission</div>
            <div className="font-mono text-slate-400">Status: {permState.toUpperCase()}</div>
            <button
              type="button"
              disabled={permState === 'unsupported' || permState === 'granted'}
              onClick={() => void handleRequestPerm()}
              className="w-full min-h-[38px] px-3 rounded-lg bg-sky-500/15 border border-sky-500/40 text-sky-300 font-medium disabled:opacity-50"
            >
              {permState === 'granted'
                ? 'Permission Granted'
                : permState === 'unsupported'
                  ? 'Unsupported'
                  : 'Enable Notifications'}
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              onChange({
                ...config,
                browserNotificationsEnabled: !config.browserNotificationsEnabled,
              })
            }
            className={`min-h-[44px] rounded-lg border p-3 text-left flex flex-col justify-between ${
              config.browserNotificationsEnabled
                ? 'border-emerald-500/40 bg-emerald-500/10'
                : 'border-slate-800 bg-[#09101D]'
            }`}
          >
            <span className="font-semibold text-slate-200 flex items-center gap-1.5">
              <Bell className="w-3.5 h-3.5" /> System / SW Alerts
            </span>
            <span className="font-mono text-xs text-slate-400">
              {config.browserNotificationsEnabled ? 'ON (Relayed via SW)' : 'OFF (In-App only)'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              const next = !config.soundEnabled;
              onChange({ ...config, soundEnabled: next });
              if (next) playAlertChime();
            }}
            className={`min-h-[44px] rounded-lg border p-3 text-left flex flex-col justify-between ${
              config.soundEnabled
                ? 'border-emerald-500/40 bg-emerald-500/10'
                : 'border-slate-800 bg-[#09101D]'
            }`}
          >
            <span className="font-semibold text-slate-200 flex items-center gap-1.5">
              <Volume2 className="w-3.5 h-3.5" /> Audio Chime
            </span>
            <span className="font-mono text-xs text-slate-400">
              {config.soundEnabled ? 'ON' : 'OFF'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              const next = !config.vibrationEnabled;
              onChange({ ...config, vibrationEnabled: next });
              if (next) triggerDeviceVibration();
            }}
            className={`min-h-[44px] rounded-lg border p-3 text-left flex flex-col justify-between ${
              config.vibrationEnabled
                ? 'border-emerald-500/40 bg-emerald-500/10'
                : 'border-slate-800 bg-[#09101D]'
            }`}
          >
            <span className="font-semibold text-slate-200">Mobile Vibration</span>
            <span className="font-mono text-xs text-slate-400">
              {config.vibrationEnabled ? 'ON (Haptic pulse)' : 'OFF'}
            </span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-800/70">
          <div>
            <label htmlFor="alert-cd" className="text-xs text-slate-400 block mb-1">
              Deduplication Cooldown (seconds per unique event)
            </label>
            <input
              id="alert-cd"
              type="number"
              min="15"
              max="3600"
              value={config.cooldownSeconds}
              onChange={(e) =>
                onChange({
                  ...config,
                  cooldownSeconds: Math.max(15, parseInt(e.target.value, 10) || 90),
                })
              }
              className="w-full min-h-[44px] px-3 rounded-lg bg-[#09101D] border border-slate-800 text-sm font-mono text-slate-100"
            />
          </div>

          <div>
            <label htmlFor="alert-liq" className="text-xs text-slate-400 block mb-1">
              Approaching Liquidity Distance (ATR multiplier)
            </label>
            <input
              id="alert-liq"
              type="number"
              step="0.05"
              min="0.1"
              max="2.0"
              value={config.approachingLiquidityAtr}
              onChange={(e) =>
                onChange({
                  ...config,
                  approachingLiquidityAtr: Math.max(0.1, parseFloat(e.target.value) || 0.45),
                })
              }
              className="w-full min-h-[44px] px-3 rounded-lg bg-[#09101D] border border-slate-800 text-sm font-mono text-slate-100"
            />
          </div>
        </div>

        <p className="text-[11px] text-slate-400">
          Service Worker notification relay: {hasPushManager ? 'PushManager API supported in browser' : 'Local notification mode'}. Note: client-side Service Worker notifications fire whenever the PWA is open or active in memory; delivering remote Web Push when an app is completely terminated requires an external VAPID push server.
        </p>
      </section>

      {/* 11 Alert Trigger Toggles */}
      <section className="rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-3">
        <h2 className="text-sm font-semibold text-slate-100">Configurable Alert Triggers</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
          {TRIGGER_LABELS.map((item) => {
            const on = config.triggers[item.key];
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => toggleTrigger(item.key)}
                className={`min-h-[48px] px-3 py-2 rounded-lg border text-left flex items-center justify-between gap-2 ${
                  on
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-slate-100'
                    : 'border-slate-800 bg-[#09101D] text-slate-400'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-medium truncate">{item.label}</div>
                  <div className="text-[11px] text-slate-400 truncate">{item.desc}</div>
                </div>
                <span className={`font-mono font-bold shrink-0 ${on ? 'text-emerald-400' : 'text-slate-500'}`}>
                  {on ? 'ON' : 'OFF'}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Alert Format Preview + History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <section className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-2">
          <h2 className="text-sm font-semibold text-slate-100">Alert Message Template</h2>
          <pre className="rounded-lg bg-[#060B14] border border-slate-800 p-3 text-xs font-mono text-slate-200 whitespace-pre-wrap leading-relaxed">
            {sampleTemplate}
          </pre>
        </section>

        <section className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-100">
              Alert History ({history.length})
            </h2>
            <div className="flex items-center gap-2">
              {history.some((h) => !h.acknowledged) && (
                <button
                  type="button"
                  onClick={onAcknowledgeAll}
                  className="min-h-[34px] px-2.5 rounded border border-slate-700 text-xs text-slate-200 flex items-center gap-1"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>Mark Read</span>
                </button>
              )}
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={onClearHistory}
                  className="min-h-[34px] px-2.5 rounded border border-slate-800 text-xs text-slate-400 hover:text-rose-400 flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              )}
            </div>
          </div>

          {history.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              No triggered alerts recorded yet. Click Test Alert above to verify delivery.
            </p>
          ) : (
            <div className="space-y-2 max-h-[340px] overflow-y-auto">
              {history.slice(0, 30).map((item) => (
                <div
                  key={item.id}
                  className={`rounded-lg border p-3 text-xs space-y-1.5 ${
                    item.acknowledged
                      ? 'border-slate-800 bg-[#09101D]'
                      : 'border-amber-500/40 bg-amber-500/5'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-mono">
                    <span className="font-bold text-sky-300">{item.title}</span>
                    <span className="text-slate-400">
                      {formatPrice(item.price)} · {formatMsTimestamp(item.createdAtMs)}
                    </span>
                  </div>
                  <pre className="text-[11px] font-mono text-slate-300 whitespace-pre-wrap">
                    {item.message}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
