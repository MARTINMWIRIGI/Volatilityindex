import { useMemo, useState } from 'react';
import { AlertCircle, FlaskConical, Play, Trash2 } from 'lucide-react';
import { runIctHistoricalBacktest } from '../engine/ictBacktest';
import type {
  IctConfig,
  IctRecordedSignal,
  PaperTradeOutcome,
} from '../types/ict';
import type { OhlcCandle, TurboConfig } from '../types/trading';
import { formatCurrency, formatEpochTime, formatMsTimestamp, formatPrice } from '../utils/format';

interface IctHistoryBacktestPanelProps {
  recordedSignals: IctRecordedSignal[];
  onUpdatePaperOutcome: (
    id: string,
    outcome: PaperTradeOutcome,
    paperPnl?: number | null,
    paperNotes?: string,
  ) => void;
  onClearHistory: () => void;
  candles1m: OhlcCandle[];
  candles5m: OhlcCandle[];
  candles15m: OhlcCandle[];
  ictConfig: IctConfig;
  turboConfig: TurboConfig;
}

export function IctHistoryBacktestPanel({
  recordedSignals,
  onUpdatePaperOutcome,
  onClearHistory,
  candles1m,
  candles5m,
  candles15m,
  ictConfig,
  turboConfig,
}: IctHistoryBacktestPanelProps) {
  const [filterDecision, setFilterDecision] = useState<'ALL' | 'ENTRIES' | 'WAIT'>('ALL');
  const [backtestRanCount, setBacktestRanCount] = useState(0);

  // Live Paper-Trading Statistics (strictly separated from historical backtest)
  const paperStats = useMemo(() => {
    const marked = recordedSignals.filter(
      (r) => r.paperOutcome === 'WIN' || r.paperOutcome === 'LOSS' || r.paperOutcome === 'BREAKEVEN',
    );
    const wins = marked.filter((r) => r.paperOutcome === 'WIN').length;
    const losses = marked.filter((r) => r.paperOutcome === 'LOSS').length;
    const decided = wins + losses;

    const byType = {
      UP: marked.filter((r) => r.setupDirection === 'UP'),
      DOWN: marked.filter((r) => r.setupDirection === 'DOWN'),
    };
    const byAlignment: Record<string, { total: number; wins: number }> = {};
    const byVolatility: Record<string, { total: number; wins: number }> = {};

    for (const r of marked) {
      if (!byAlignment[r.htfAlignment]) byAlignment[r.htfAlignment] = { total: 0, wins: 0 };
      byAlignment[r.htfAlignment].total += 1;
      if (r.paperOutcome === 'WIN') byAlignment[r.htfAlignment].wins += 1;

      if (!byVolatility[r.volatilityRegime]) byVolatility[r.volatilityRegime] = { total: 0, wins: 0 };
      byVolatility[r.volatilityRegime].total += 1;
      if (r.paperOutcome === 'WIN') byVolatility[r.volatilityRegime].wins += 1;
    }

    return {
      totalLogged: recordedSignals.length,
      markedCount: marked.length,
      wins,
      losses,
      winRate: decided > 0 ? (wins / decided) * 100 : 0,
      upCount: byType.UP.length,
      upWins: byType.UP.filter((r) => r.paperOutcome === 'WIN').length,
      downCount: byType.DOWN.length,
      downWins: byType.DOWN.filter((r) => r.paperOutcome === 'WIN').length,
      byAlignment,
      byVolatility,
    };
  }, [recordedSignals]);

  const lastClosed1mEpoch =
    candles1m.length >= 2 ? candles1m[candles1m.length - 2].epoch : 0;
  const closed1mCount = Math.max(0, candles1m.length - 1);

  // Historical Backtest (strictly zero look-ahead, closed candles only)
  const backtest = useMemo(() => {
    if (backtestRanCount === 0 && closed1mCount < 75) return null;
    return runIctHistoricalBacktest({
      candles1m: candles1m.slice(0, -1),
      candles5m: candles5m.slice(0, -1),
      candles15m: candles15m.slice(0, -1),
      ictConfig,
      turboConfig,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backtestRanCount, closed1mCount, lastClosed1mEpoch, ictConfig, turboConfig]);

  const visibleSignals = recordedSignals.filter((s) => {
    if (filterDecision === 'ENTRIES') return s.decision !== 'WAIT / NO TRADE';
    if (filterDecision === 'WAIT') return s.decision === 'WAIT / NO TRADE';
    return true;
  });

  return (
    <div className="space-y-4">
      {/* SECTION A: Live Signal Recorder & Paper-Trading Evidence */}
      <section className="rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Live ICT Signal History & Paper-Trading Log
            </h2>
            <p className="text-xs text-slate-400">
              Records live signal evaluations (including WAIT transitions) with candle context. Kept strictly separate from historical backtesting.
            </p>
          </div>
          {recordedSignals.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="min-h-[38px] px-3 rounded-lg border border-slate-800 hover:border-rose-500/40 hover:text-rose-400 text-xs text-slate-400 flex items-center gap-1.5 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Log</span>
            </button>
          )}
        </div>

        {/* Paper Trading Summary */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
          <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3">
            <div className="font-sans text-slate-400">Signals Recorded</div>
            <div className="mt-1 text-base font-bold text-slate-100">{paperStats.totalLogged}</div>
          </div>
          <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3">
            <div className="font-sans text-slate-400">Paper-Marked Setups</div>
            <div className="mt-1 text-base font-bold text-sky-400">{paperStats.markedCount}</div>
          </div>
          <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3">
            <div className="font-sans text-slate-400">Paper Win Rate</div>
            <div className="mt-1 text-base font-bold text-emerald-400">
              {paperStats.wins + paperStats.losses > 0 ? `${paperStats.winRate.toFixed(1)}%` : '—'}
            </div>
          </div>
          <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3">
            <div className="font-sans text-slate-400">UP / DOWN Marked</div>
            <div className="mt-1 text-base font-bold text-slate-200">
              {paperStats.upWins}/{paperStats.upCount} · {paperStats.downWins}/{paperStats.downCount}
            </div>
          </div>
        </div>

        {paperStats.markedCount < 20 && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 flex items-start gap-2 text-xs text-amber-200">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              Small live paper-trading sample size (n = {paperStats.markedCount}). At least 20–30+ resolved paper trades across varied market conditions are required before treating results as meaningful evidence.
            </span>
          </div>
        )}

        {/* Filter Bar */}
        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#09101D] border border-slate-800 w-fit">
          {(
            [
              { id: 'ALL', label: `All (${recordedSignals.length})` },
              {
                id: 'ENTRIES',
                label: `Entries (${recordedSignals.filter((r) => r.decision !== 'WAIT / NO TRADE').length})`,
              },
              {
                id: 'WAIT',
                label: `WAIT (${recordedSignals.filter((r) => r.decision === 'WAIT / NO TRADE').length})`,
              },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterDecision(f.id)}
              className={`min-h-[34px] px-3 text-xs rounded-md transition-colors whitespace-nowrap ${
                filterDecision === f.id
                  ? 'bg-sky-500/20 text-sky-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Recorded Signal List */}
        {visibleSignals.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-lg">
            Signal transitions from the live 1m ICT engine will appear here automatically.
          </div>
        ) : (
          <div className="divide-y divide-slate-800/70 max-h-[420px] overflow-y-auto">
            {visibleSignals.slice(0, 40).map((rec) => (
              <div key={rec.id} className="py-3 flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`font-mono font-bold ${
                        rec.decision === 'ENTER UP'
                          ? 'text-emerald-400'
                          : rec.decision === 'ENTER DOWN'
                            ? 'text-rose-400'
                            : 'text-amber-400'
                      }`}
                    >
                      {rec.decision}
                    </span>
                    <span className="text-slate-500">·</span>
                    <span className="font-mono text-slate-200">
                      Spot {formatPrice(rec.marketPrice)}
                    </span>
                    <span className="text-slate-500">·</span>
                    <span className="font-mono text-sky-400">
                      Score {rec.confluenceScore}/100
                    </span>
                    <span className="text-slate-500">·</span>
                    <span className="text-slate-400">
                      {rec.htfAlignment.replace('_', ' ')} · {rec.volatilityRegime}
                    </span>
                  </div>
                  <span className="font-mono text-slate-400">
                    {formatMsTimestamp(rec.recordedAtMs)} ({rec.candleContext.length} bars)
                  </span>
                </div>

                <p className="text-xs text-slate-300">{rec.missingConditionReason}</p>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['WIN', 'LOSS', 'BREAKEVEN', 'SKIPPED'] as PaperTradeOutcome[]).map(
                      (out) => (
                        <button
                          key={out}
                          type="button"
                          onClick={() => onUpdatePaperOutcome(rec.id, out)}
                          className={`min-h-[32px] px-2.5 rounded text-[11px] font-mono border transition-colors ${
                            rec.paperOutcome === out
                              ? out === 'WIN'
                                ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
                                : out === 'LOSS'
                                  ? 'border-rose-500 bg-rose-500/20 text-rose-300'
                                  : 'border-sky-500 bg-sky-500/20 text-sky-300'
                              : 'border-slate-800 bg-[#09101D] text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {out}
                        </button>
                      ),
                    )}
                  </div>
                  <span className="text-[11px] font-mono text-slate-500">
                    Paper Status: {rec.paperOutcome}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* SECTION B: Historical Backtester (Zero Look-Ahead Bias) */}
      <section className="rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <FlaskConical className="w-4 h-4 text-sky-400" />
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Zero-Look-Ahead Historical ICT Backtest
              </h2>
              <p className="text-xs text-slate-400">
                Simulates your active ICT filters & Turbo barrier rules bar-by-bar across closed historical candles ({candles1m.length} 1m bars loaded).
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setBacktestRanCount((c) => c + 1)}
            className="min-h-[40px] px-4 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Re-run Backtest</span>
          </button>
        </div>

        {!backtest || backtest.totalBarsEvaluated === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-lg">
            Waiting for at least 75 closed 1-minute candles to run historical backtest...
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs font-mono tabular-nums">
              <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3">
                <div className="font-sans text-slate-400">Closed Bars Tested</div>
                <div className="mt-1 text-base font-bold text-slate-100">
                  {backtest.totalBarsEvaluated}
                </div>
              </div>
              <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3">
                <div className="font-sans text-slate-400">Entry Setups Found</div>
                <div className="mt-1 text-base font-bold text-sky-400">
                  {backtest.totalSignalsFound} (UP {backtest.enterUpCount} / DN {backtest.enterDownCount})
                </div>
              </div>
              <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3">
                <div className="font-sans text-slate-400">WAIT Bars</div>
                <div className="mt-1 text-base font-bold text-amber-400">
                  {backtest.waitCount}
                </div>
              </div>
              <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3">
                <div className="font-sans text-slate-400">Simulated Win Rate</div>
                <div className="mt-1 text-base font-bold text-slate-100">
                  {backtest.totalSignalsFound > 0 ? `${backtest.winRate.toFixed(1)}%` : '—'}
                </div>
              </div>
              <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3 col-span-2 sm:col-span-1">
                <div className="font-sans text-slate-400">Simulated Net P&L</div>
                <div
                  className={`mt-1 text-base font-bold ${
                    backtest.netSimulatedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {formatCurrency(backtest.netSimulatedPnl, true)}
                </div>
              </div>
            </div>

            {/* Breakdown by HTF Alignment & Volatility */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-mono tabular-nums">
              <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3 space-y-1.5">
                <div className="font-sans font-semibold text-slate-200">
                  By HTF Alignment (Backtest)
                </div>
                {Object.entries(backtest.byAlignment).map(([align, data]) => (
                  <div key={align} className="flex justify-between text-slate-300">
                    <span>{align.replace('_', ' ')}</span>
                    <span>
                      {data.wins}/{data.count} ({data.count > 0 ? `${data.winRate.toFixed(0)}%` : '—'})
                    </span>
                  </div>
                ))}
              </div>

              <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3 space-y-1.5">
                <div className="font-sans font-semibold text-slate-200">
                  By Volatility Regime (Backtest)
                </div>
                {Object.keys(backtest.byVolatility).length === 0 ? (
                  <div className="font-sans text-slate-500">No triggered entries in this sample.</div>
                ) : (
                  Object.entries(backtest.byVolatility).map(([reg, data]) => (
                    <div key={reg} className="flex justify-between text-slate-300">
                      <span>{reg}</span>
                      <span>
                        {data.wins}/{data.count} ({data.winRate.toFixed(0)}%)
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {backtest.trades.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-xs font-mono tabular-nums">
                  <thead>
                    <tr className="text-left text-slate-400 border-b border-slate-800">
                      <th className="py-2 pr-3 font-medium">Time</th>
                      <th className="py-2 pr-3 font-medium">Setup</th>
                      <th className="py-2 pr-3 font-medium text-right">Entry</th>
                      <th className="py-2 pr-3 font-medium text-right">Barrier</th>
                      <th className="py-2 pr-3 font-medium text-right">Score</th>
                      <th className="py-2 pr-3 font-medium">Outcome</th>
                      <th className="py-2 font-medium text-right">Sim P&L</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {backtest.trades.slice(0, 12).map((t) => (
                      <tr key={t.id}>
                        <td className="py-1.5 pr-3 text-slate-400">
                          {formatEpochTime(t.entryCandleEpoch)}
                        </td>
                        <td
                          className={`py-1.5 pr-3 font-semibold ${
                            t.decision === 'ENTER UP' ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {t.decision}
                        </td>
                        <td className="py-1.5 pr-3 text-right text-slate-200">
                          {formatPrice(t.entryPrice)}
                        </td>
                        <td className="py-1.5 pr-3 text-right text-amber-300">
                          {formatPrice(t.barrierPrice)}
                        </td>
                        <td className="py-1.5 pr-3 text-right text-sky-400">
                          {t.confluenceScore}
                        </td>
                        <td
                          className={`py-1.5 pr-3 font-semibold ${
                            t.outcome === 'WIN' ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {t.outcome} ({t.exitReason === 'BARRIER_TOUCHED' ? 'KO' : 'EXP'})
                        </td>
                        <td
                          className={`py-1.5 text-right font-semibold ${
                            t.simulatedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {formatCurrency(t.simulatedPnl, true)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="rounded-lg border border-slate-800 bg-[#09101D] px-3 py-2 text-[11px] text-slate-400">
              Sample Size & Validation Notice: Historical backtesting uses only the 300-bar rolling candle window ({backtest.totalSignalsFound} simulated setups). Small samples are unreliable, and historical simulation never guarantees future profitability until independently validated across large out-of-sample datasets.
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
