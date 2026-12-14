import { Bell, Download, Menu, RefreshCw } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { ConnectionStatus, InstrumentInfo, NavTab, TickData } from '../types/trading';
import { formatEpochTime, formatPrice } from '../utils/format';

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
    ? 'OFFLINE'
    : status === 'LIVE' && isStale
      ? 'STALE'
      : status;

  return (
    <header className="sticky top-0 z-30 h-14 border-b border-slate-800 bg-[#060B14]/95 backdrop-blur-md px-3 sm:px-5 flex items-center justify-between gap-2 sm:gap-4">
      {/* Left: Hamburger + Brand / Section */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Open navigation menu"
          className="min-h-[44px] min-w-[44px] -ml-1 flex items-center justify-center rounded-lg border border-slate-800 bg-[#0C1322] hover:bg-slate-800 text-slate-200 transition-colors shrink-0"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="min-w-0">
          <div className="text-sm sm:text-base font-bold tracking-tight text-slate-100 whitespace-nowrap truncate">
            V100(1s) ICT Terminal
          </div>
          <div className="text-[11px] text-slate-400 whitespace-nowrap truncate">
            {activeTabTitle}
            {instrument ? ` · ${instrument.symbol}` : ''}
          </div>
        </div>
      </div>

      {/* Center: Live Price & Connection Status */}
      <div className="flex items-center gap-3 sm:gap-5 min-w-0">
        <div className="flex items-baseline gap-2 font-mono tabular-nums">
          <span
            className={`text-sm sm:text-lg font-bold ${
              delta > 0
                ? 'text-emerald-400'
                : delta < 0
                  ? 'text-rose-400'
                  : 'text-slate-100'
            }`}
          >
            {formatPrice(quote)}
          </span>
          {latestTick && (
            <span className="hidden md:inline text-xs text-slate-400">
              {formatEpochTime(latestTick.epoch)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 text-xs font-mono whitespace-nowrap shrink-0">
          {isOnline && status === 'LIVE' && !isStale && (
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
          )}
          <span className={`font-semibold ${statusTone}`}>{statusLabel}</span>
        </div>
      </div>

      {/* Right: Install PWA (when eligible) + Alerts + Reconnect */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {!isInstalled && isInstallable && (
          <button
            type="button"
            onClick={() => void install()}
            className="hidden sm:flex min-h-[40px] px-3 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Install</span>
          </button>
        )}
        {!isInstalled && !isInstallable && isIOS && (
          <button
            type="button"
            onClick={() => onNavigate('pwa')}
            className="hidden sm:flex min-h-[40px] px-2.5 rounded-lg border border-sky-500/40 bg-sky-500/10 text-sky-300 text-xs font-medium items-center gap-1 transition-colors whitespace-nowrap shrink-0"
          >
            Install iOS
          </button>
        )}

        <button
          type="button"
          onClick={() => onNavigate('alerts')}
          aria-label="Open alerts and notifications"
          className="relative min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-800 bg-[#0C1322] hover:bg-slate-800 text-slate-200 transition-colors shrink-0"
        >
          <Bell className="w-4 h-4" />
          {unreadAlertsCount > 0 && (
            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-400" />
          )}
        </button>

        <button
          type="button"
          onClick={onReconnect}
          title="Reconnect live Deriv feed"
          className="min-h-[40px] px-2.5 sm:px-3 rounded-lg border border-slate-800 bg-[#0C1322] hover:bg-slate-800 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Reconnect</span>
        </button>
      </div>
    </header>
  );
}
