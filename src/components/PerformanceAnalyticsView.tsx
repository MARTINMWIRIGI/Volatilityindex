import type {
  IctConfig,
  IctRecordedSignal,
  PaperTradeOutcome,
} from '../types/ict';
import type { ChartInterval, OhlcCandle, PerformanceStats, RiskConfig, TurboConfig } from '../types/trading';
import { formatCurrency } from '../utils/format';
import { GrowthTrackerView } from './GrowthTrackerView';
import { IctHistoryBacktestPanel } from './IctHistoryBacktestPanel';

interface PerformanceAnalyticsViewProps {
  riskConfig: RiskConfig;
  stats: PerformanceStats;
  recordedSignals: IctRecordedSignal[];
  onUpdatePaperOutcome: (
    id: string,
    outcome: PaperTradeOutcome,
    paperPnl?: number | null,
    paperNotes?: string,
  ) => void;
  onClearIctHistory: () => void;
  candles1m: OhlcCandle[];
  candles5m: OhlcCandle[];
  candles15m: OhlcCandle[];
  candlesByInterval?: Partial<Record<ChartInterval, OhlcCandle[]>>;
  ictConfig: IctConfig;
  turboConfig: TurboConfig;
  onLogTradeClick: () => void;
}

export function PerformanceAnalyticsView({
  riskConfig,
  stats,
  recordedSignals,
  onUpdatePaperOutcome,
  onClearIctHistory,
  candles1m,
  candles5m,
  candles15m,
  candlesByInterval,
  ictConfig,
  turboConfig,
  onLogTradeClick,
}: PerformanceAnalyticsViewProps) {
  const confirmedSignalsCount = recordedSignals.filter(
    (s) => s.decision !== 'WAIT / NO TRADE',
  ).length;

  return (
    <div className="space-y-6">
      {/* Signal & Journal Breakdown Cards */}
      <section className="rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-4">
        <div>
          <h2 className="text-sm sm:text-base font-semibold text-slate-100">
            ICT & Journal Performance Breakdown
          </h2>
          <p className="text-xs text-slate-400">
            Metrics derived strictly from recorded signals and your logged Trade Journal entries.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
          <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3">
            <div className="font-sans text-slate-400">Total Setups Logged</div>
            <div className="mt-1 text-base font-bold text-slate-100">{recordedSignals.length}</div>
          </div>
          <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3">
            <div className="font-sans text-slate-400">Confirmed Entries</div>
            <div className="mt-1 text-base font-bold text-sky-400">{confirmedSignalsCount}</div>
          </div>
          <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3">
            <div className="font-sans text-slate-400">Average R Multiple</div>
            <div className="mt-1 text-base font-bold text-emerald-400">
              {stats.averageRMultiple !== null ? `${stats.averageRMultiple}R` : '—'}
            </div>
          </div>
          <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3">
            <div className="font-sans text-slate-400">Journal Wins / Losses</div>
            <div className="mt-1 text-base font-bold text-slate-100">
              {stats.wins}W / {stats.losses}L
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs font-mono tabular-nums">
          <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3 space-y-1.5">
            <div className="font-sans font-semibold text-slate-200">By Direction</div>
            {(['UP', 'DOWN'] as const).map((dir) => {
              const slot = stats.byDirection[dir];
              return (
                <div key={dir} className="flex justify-between text-slate-300">
                  <span>{dir}</span>
                  <span>
                    {slot.wins}/{slot.count} ({slot.winRate.toFixed(0)}%) · {formatCurrency(slot.pnl, true)}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3 space-y-1.5">
            <div className="font-sans font-semibold text-slate-200">By Timeframe</div>
            {Object.keys(stats.byTimeframe).length === 0 ? (
              <div className="font-sans text-slate-500">Log trades to populate timeframe stats.</div>
            ) : (
              Object.entries(stats.byTimeframe).map(([tf, d]) => (
                <div key={tf} className="flex justify-between text-slate-300">
                  <span>{tf}</span>
                  <span>
                    {d.wins}/{d.count} ({d.winRate.toFixed(0)}%) · {formatCurrency(d.pnl, true)}
                  </span>
                </div>
              ))
            )}
          </div>

          <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3 space-y-1.5">
            <div className="font-sans font-semibold text-slate-200">By Setup Type</div>
            {Object.keys(stats.bySetupType).length === 0 ? (
              <div className="font-sans text-slate-500">Log trades to populate setup stats.</div>
            ) : (
              Object.entries(stats.bySetupType).map(([setup, d]) => (
                <div key={setup} className="flex justify-between text-slate-300 gap-2">
                  <span className="truncate">{setup}</span>
                  <span className="shrink-0">
                    {d.wins}/{d.count} ({d.winRate.toFixed(0)}%)
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Preserved $500 Growth Tracker & Equity Curve */}
      <GrowthTrackerView
        riskConfig={riskConfig}
        stats={stats}
        onLogTradeClick={onLogTradeClick}
      />

      {/* Preserved Live Paper-Trading Log & Zero-Look-Ahead OOS Backtester */}
      <IctHistoryBacktestPanel
        recordedSignals={recordedSignals}
        onUpdatePaperOutcome={onUpdatePaperOutcome}
        onClearHistory={onClearIctHistory}
        candles1m={candles1m}
        candles5m={candles5m}
        candles15m={candles15m}
        candlesByInterval={candlesByInterval}
        ictConfig={ictConfig}
        turboConfig={turboConfig}
      />
    </div>
  );
}
