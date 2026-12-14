import { RefreshCw } from 'lucide-react';
import type { ConnectionStatus, InstrumentInfo, TickData } from '../types/trading';
import { formatEpochTime, formatPrice } from '../utils/format';

interface TerminalHeaderProps {
  status: ConnectionStatus;
  isStale: boolean;
  instrument: InstrumentInfo | null;
  latestTick: TickData | null;
  previousTickQuote: number | null;
  onReconnect: () => void;
}

export function TerminalHeader({
  status,
  isStale,
  instrument,
  latestTick,
  previousTickQuote,
  onReconnect,
}: TerminalHeaderProps) {
  const quote = latestTick?.quote ?? null;
  const delta =
    quote !== null && previousTickQuote !== null ? quote - previousTickQuote : 0;

  const statusTone =
    status === 'LIVE' && !isStale
      ? 'text-emerald-400'
      : status === 'CONNECTING' || status === 'RECONNECTING' || isStale
        ? 'text-amber-400'
        : 'text-rose-400';

  const statusLabel =
    status === 'LIVE' && isStale ? 'STALE' : status;

  return (
    <header className="sticky top-0 z-30 h-12 md:h-14 border-b border-slate-800 bg-[#060B14]/95 backdrop-blur-md px-3 sm:px-5 flex items-center justify-between gap-4">
      {/* Zone 1: Brand Title */}
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="text-sm sm:text-base font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
          V100(1s) Turbo Terminal
        </span>
        {instrument && (
          <span className="hidden lg:inline text-xs font-mono text-slate-400 whitespace-nowrap shrink-0">
            {instrument.symbol} · {instrument.displayName}
          </span>
        )}
      </div>

      {/* Zone 2: Live Price & Connection Telemetry */}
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
            <span className="hidden sm:inline text-xs text-slate-400">
              {formatEpochTime(latestTick.epoch)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs font-mono whitespace-nowrap shrink-0">
          {status === 'LIVE' && !isStale && (
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
          )}
          <span className={`font-semibold ${statusTone}`}>{statusLabel}</span>
        </div>
      </div>

      {/* Zone 3: Reconnect Action */}
      <button
        type="button"
        onClick={onReconnect}
        title="Reconnect live Deriv feed"
        className="min-h-[36px] md:min-h-[40px] px-3 rounded-lg border border-slate-800 bg-[#0C1322] hover:bg-slate-800 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
      >
        <RefreshCw className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Reconnect</span>
      </button>
    </header>
  );
}
