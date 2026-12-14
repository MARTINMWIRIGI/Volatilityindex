import { Bell, Download, Menu, RefreshCw } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { ConnectionStatus, InstrumentInfo, NavTab, TickData } from '../types/trading';
import { formatPrice } from '../utils/format';

interface TerminalHeaderProps {
  status: ConnectionStatus;
  isStale: boolean;
  isOnline: boolean;
  instrument: InstrumentInfo | null;
  latestTick: TickData | null;
  previousTickQuote: number | null;
  unreadAlertsCount: number;
  activeTabTitle: string;
  onOpenMenu: () => void;
  onNavigate: (tab: NavTab) => void;
  onReconnect: () => void;
}

export function TerminalHeader({
  status,
  isStale,
  isOnline,
  instrument,
  latestTick,
  previousTickQuote,
  unreadAlertsCount,
  activeTabTitle,
  onOpenMenu,
  onNavigate,
  onReconnect,
}: TerminalHeaderProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const quote = latestTick?.quote ?? null;
  const delta =
    quote !== null && previousTickQuote !== null ? quote - previousTickQuote : 0;

  const statusTone = !isOnline
    ? 'text-rose-400'
    : status === 'LIVE' && !isStale
      ? 'text-emerald-400'
      : status === 'CONNECTING' || status === 'RECONNECTING' || isStale
        ? 'text-amber-400'
        : 'text-rose-400';

  const statusLabel = !isOnline
    ? 'OFF'
    : status === 'LIVE' && isStale
      ? 'STALE'
      : status === 'RECONNECTING'
        ? 'RECON'
        : status === 'CONNECTING'
          ? 'SYNC'
          : status === 'DISCONNECTED'
            ? 'DISC'
            : 'LIVE';

  return (
    <header className="sticky top-0 z-30 h-12 border-b border-slate-800/90 bg-[#060B14]/95 backdrop-blur-md px-2.5 sm:px-4 flex items-center justify-between gap-2">
      {/* Left: Compact Hamburger + Single-Line Breadcrumb */}
      <div className="flex items-center gap-2 min-w-0">
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Open navigation menu"
          className="h-9 w-9 flex items-center justify-center rounded-md border border-slate-800/90 bg-[#0C1322] hover:bg-slate-800 text-slate-200 transition-colors shrink-0"
        >
          <Menu className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-1.5 min-w-0 text-xs sm:text-sm leading-none">
          <span
            className="font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
            title={instrument?.displayName ?? 'Volatility 100 (1s)'}
          >
            V100(1s)
          </span>
          <span className="text-slate-600 shrink-0">/</span>
          <span className="text-slate-400 truncate font-medium">{activeTabTitle}</span>
        </div>
      </div>

      {/* Right: Compact Live Quote + Status + Neat Icon Actions */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <div className="flex items-center gap-2 font-mono tabular-nums whitespace-nowrap">
          <span
            className={`text-sm sm:text-base font-bold ${
              delta > 0
                ? 'text-emerald-400'
                : delta < 0
                  ? 'text-rose-400'
                  : 'text-slate-100'
            }`}
          >
            {formatPrice(quote)}
          </span>
          <span className="text-slate-700" aria-hidden="true">
            ·
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold">
            {isOnline && status === 'LIVE' && !isStale && (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
            )}
            <span className={statusTone}>{statusLabel}</span>
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={() => void install()}
              aria-label="Install app"
              title="Install PWA"
              className="h-8 w-8 flex items-center justify-center rounded-md bg-sky-500/15 border border-sky-500/40 hover:bg-sky-500/25 text-sky-300 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          )}
          {!isInstalled && !isInstallable && isIOS && (
            <button
              type="button"
              onClick={() => onNavigate('pwa')}
              aria-label="iOS Install Guide"
              title="iOS Install Guide"
              className="h-8 w-8 flex items-center justify-center rounded-md border border-sky-500/40 bg-sky-500/10 text-sky-300 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigate('alerts')}
            aria-label="Open alerts and notifications"
            title="Alerts & Push Notifications"
            className="relative h-8 w-8 flex items-center justify-center rounded-md border border-slate-800/90 bg-[#0C1322] hover:bg-slate-800 text-slate-200 transition-colors"
          >
            <Bell className="w-3.5 h-3.5" />
            {unreadAlertsCount > 0 && (
              <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-amber-400" />
            )}
          </button>

          <button
            type="button"
            onClick={onReconnect}
            aria-label="Reconnect live Deriv feed"
            title="Reconnect live Deriv feed"
            className="h-8 w-8 flex items-center justify-center rounded-md border border-slate-800/90 bg-[#0C1322] hover:bg-slate-800 text-slate-200 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
}
