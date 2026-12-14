import { useEffect, useState } from 'react';
import { Download, Plus, Trash2 } from 'lucide-react';
import { ALL_CHART_INTERVALS } from '../engine/candleAggregator';
import type { MtfIctSnapshot, MtfSignalEvaluation } from '../types/ict';
import type {
  ChartInterval,
  InstrumentInfo,
  PerformanceStats,
  SignalEvaluation,
  TradeJournalEntry,
  TradeOutcome,
  TurboConfig,
} from '../types/trading';
import { formatCurrency, formatMsTimestamp, formatPrice } from '../utils/format';

interface TradeJournalViewProps {
  entries: TradeJournalEntry[];
  onAddEntry: (entry: Omit<TradeJournalEntry, 'id'>) => void;
  onDeleteEntry: (id: string) => void;
  stats: PerformanceStats;
  livePrice: number | null;
  instrument: InstrumentInfo | null;
  turboConfig: TurboConfig;
  signal: SignalEvaluation;
  mtf: MtfIctSnapshot;
  mtfSignal: MtfSignalEvaluation;
  isCooldownActive: boolean;
}

export function TradeJournalView({
  entries,
  onAddEntry,
  onDeleteEntry,
  stats,
  livePrice,
  instrument,
  turboConfig,
  signal,
  mtf,
  mtfSignal,
  isCooldownActive,
}: TradeJournalViewProps) {
  const [direction, setDirection] = useState<'UP' | 'DOWN'>(
    mtfSignal.direction !== 'NEUTRAL'
      ? mtfSignal.direction
      : signal.decision === 'DOWN'
        ? 'DOWN'
        : turboConfig.direction,
  );
  const [entryPrice, setEntryPrice] = useState<string>(
    livePrice !== null ? livePrice.toFixed(2) : '',
  );
  const [durationMinutes, setDurationMinutes] = useState<string>(
    String(turboConfig.durationMinutes),
  );
  const [stake, setStake] = useState<string>(turboConfig.stake.toFixed(2));
  const [barrier, setBarrier] = useState<string>(
    signal.barrierEvaluation.relevantBarrierPrice > 0
      ? signal.barrierEvaluation.relevantBarrierPrice.toFixed(2)
      : '',
  );
  const [outcome, setOutcome] = useState<TradeOutcome>('WIN');
  const [payout, setPayout] = useState<string>((turboConfig.stake * 1.8).toFixed(2));
  const [reason, setReason] = useState<string>(
    mtfSignal.decision !== 'WAIT / NO TRADE'
      ? mtfSignal.setupLabel
      : signal.reasons[0] || '1m EMA alignment & ICT structure confirmation',
  );
  const [htfBias, setHtfBias] = useState<string>(mtf.htfBias);
  const [ictSetup, setIctSetup] = useState<string>(mtfSignal.setupLabel || 'Manual ICT');
  const [entryTimeframe, setEntryTimeframe] = useState<ChartInterval>(
    mtfSignal.activeFibOte?.timeframe ?? '1m',
  );
  const [oteEntry, setOteEntry] = useState<string>(
    mtfSignal.activeFibOte
      ? mtfSignal.activeFibOte.oteMidpoint705.toFixed(2)
      : mtfSignal.entryZone
        ? mtfSignal.entryZone.midpoint.toFixed(2)
        : '',
  );
  const [stopLoss, setStopLoss] = useState<string>(
    mtfSignal.stopLoss !== null ? mtfSignal.stopLoss.toFixed(2) : '',
  );
  const [targetPrice, setTargetPrice] = useState<string>(
    mtfSignal.target1 !== null ? mtfSignal.target1.toFixed(2) : '',
  );
  const [rMultipleInput, setRMultipleInput] = useState<string>(
    mtfSignal.riskRewardRatio !== null ? String(mtfSignal.riskRewardRatio) : '',
  );
  const [screenshotRef, setScreenshotRef] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [filterOutcome, setFilterOutcome] = useState<'ALL' | TradeOutcome>('ALL');

  useEffect(() => {
    if (entryPrice === '' && livePrice !== null) {
      setEntryPrice(livePrice.toFixed(2));
    }
    if (barrier === '' && signal.barrierEvaluation.relevantBarrierPrice > 0) {
      setBarrier(signal.barrierEvaluation.relevantBarrierPrice.toFixed(2));
    }
  }, [livePrice, signal.barrierEvaluation.relevantBarrierPrice, entryPrice, barrier]);

  const handleOutcomeChange = (nextOutcome: TradeOutcome) => {
    setOutcome(nextOutcome);
    const parsedStake = parseFloat(stake) || 0;
    if (nextOutcome === 'LOSS') {
      setPayout('0.00');
      setRMultipleInput('-1.00');
    } else if (nextOutcome === 'BREAKEVEN') {
      setPayout(parsedStake.toFixed(2));
      setRMultipleInput('0.00');
    } else {
      if (parseFloat(payout) <= parsedStake) {
        setPayout((parsedStake * 1.8).toFixed(2));
      }
      if (mtfSignal.riskRewardRatio !== null) {
        setRMultipleInput(String(mtfSignal.riskRewardRatio));
      }
    }
  };

  const handleFillFromLive = () => {
    const dir =
      mtfSignal.direction !== 'NEUTRAL'
        ? mtfSignal.direction
        : signal.decision === 'DOWN'
          ? 'DOWN'
          : signal.decision === 'UP'
            ? 'UP'
            : turboConfig.direction;
    setDirection(dir);
    if (livePrice !== null) setEntryPrice(livePrice.toFixed(2));
    setDurationMinutes(String(turboConfig.durationMinutes));
    setStake(turboConfig.stake.toFixed(2));
    if (signal.barrierEvaluation.relevantBarrierPrice > 0) {
      setBarrier(signal.barrierEvaluation.relevantBarrierPrice.toFixed(2));
    }
    setHtfBias(mtf.htfBias);
    setIctSetup(mtfSignal.setupLabel || 'MTF ICT Setup');
    setEntryTimeframe(mtfSignal.activeFibOte?.timeframe ?? '1m');
    if (mtfSignal.activeFibOte) {
      setOteEntry(mtfSignal.activeFibOte.oteMidpoint705.toFixed(2));
    } else if (mtfSignal.entryZone) {
      setOteEntry(mtfSignal.entryZone.midpoint.toFixed(2));
    }
    if (mtfSignal.stopLoss !== null) setStopLoss(mtfSignal.stopLoss.toFixed(2));
    if (mtfSignal.target1 !== null) setTargetPrice(mtfSignal.target1.toFixed(2));
    if (mtfSignal.riskRewardRatio !== null) {
      setRMultipleInput(
        outcome === 'LOSS'
          ? '-1.00'
          : outcome === 'BREAKEVEN'
            ? '0.00'
            : String(mtfSignal.riskRewardRatio),
      );
    }
    setReason(mtfSignal.setupExplanation || signal.reasons[0] || reason);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numEntry = parseFloat(entryPrice);
    const numStake = parseFloat(stake);
    const numBarrier = parseFloat(barrier);
    const numPayout = parseFloat(payout);
    const numDur = parseInt(durationMinutes, 10) || 5;

    if (!Number.isFinite(numEntry) || !Number.isFinite(numStake) || numStake <= 0) {
      return;
    }

    const safePayout = Number.isFinite(numPayout) ? Math.max(0, numPayout) : 0;
    const pnl = Number((safePayout - numStake).toFixed(2));

    const numOte = parseFloat(oteEntry);
    const numSl = parseFloat(stopLoss);
    const numTp = parseFloat(targetPrice);
    const numR = parseFloat(rMultipleInput);

    let computedR: number | null = Number.isFinite(numR) ? Number(numR.toFixed(2)) : null;
    if (computedR === null && Number.isFinite(numSl) && Number.isFinite(numTp) && numSl !== numEntry) {
      if (outcome === 'LOSS') computedR = -1;
      else if (outcome === 'BREAKEVEN') computedR = 0;
      else {
        const risk = Math.abs(numEntry - numSl);
        const reward = Math.abs(numTp - numEntry);
        if (risk > 0.01) computedR = Number((reward / risk).toFixed(2));
      }
    }

    onAddEntry({
      timestamp: Date.now(),
      instrument: instrument?.symbol || '1HZ100V',
      htfBias: htfBias.trim() || mtf.htfBias,
      ictSetup: ictSetup.trim() || 'Manual ICT',
      entryTimeframe,
      oteEntry: Number.isFinite(numOte) ? numOte : null,
      stopLoss: Number.isFinite(numSl) ? numSl : null,
      targetPrice: Number.isFinite(numTp) ? numTp : null,
      rMultiple: computedR,
      entryPrice: numEntry,
      direction,
      durationMinutes: numDur,
      stake: numStake,
      barrier: Number.isFinite(numBarrier) ? numBarrier : numEntry,
      payout: safePayout,
      outcome,
      pnl,
      reason: reason.trim() || 'Manual entry',
      notes: notes.trim(),
      screenshotRef: screenshotRef.trim(),
    });

    setNotes('');
    setScreenshotRef('');
  };

  const handleExportCsv = () => {
    const headers = [
      'DateTime',
      'Instrument',
      'HTFBias',
      'ICTSetup',
      'Timeframe',
      'Direction',
      'EntryPrice',
      'OTEEntry',
      'StopLoss',
      'TargetPrice',
      'RMultiple',
      'DurationMin',
      'Stake',
      'Barrier',
      'Payout',
      'Outcome',
      'PnL',
      'Reason',
      'ScreenshotRef',
      'Notes',
    ];
    const rows = entries.map((e) => [
      new Date(e.timestamp).toISOString(),
      e.instrument || '1HZ100V',
      e.htfBias || '',
      `"${(e.ictSetup || '').replace(/"/g, '""')}"`,
      e.entryTimeframe || `${e.durationMinutes}m`,
      e.direction,
      e.entryPrice.toFixed(2),
      e.oteEntry !== null && e.oteEntry !== undefined ? e.oteEntry.toFixed(2) : '',
      e.stopLoss !== null && e.stopLoss !== undefined ? e.stopLoss.toFixed(2) : '',
      e.targetPrice !== null && e.targetPrice !== undefined ? e.targetPrice.toFixed(2) : '',
      e.rMultiple !== null && e.rMultiple !== undefined ? e.rMultiple.toFixed(2) : '',
      e.durationMinutes,
      e.stake.toFixed(2),
      e.barrier.toFixed(2),
      e.payout.toFixed(2),
      e.outcome,
      e.pnl.toFixed(2),
      `"${e.reason.replace(/"/g, '""')}"`,
      `"${e.screenshotRef.replace(/"/g, '""')}"`,
      `"${e.notes.replace(/"/g, '""')}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `v100_ict_journal_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredEntries =
    filterOutcome === 'ALL'
      ? entries
      : entries.filter((e) => e.outcome === filterOutcome);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold text-slate-100">
            Trade Journal & ICT Execution Log
          </h1>
          <p className="text-xs text-slate-400">
            Log every trade with HTF bias, ICT setup, OTE entry, SL, target, and R multiple. Metrics derive strictly from your logged trades.
          </p>
        </div>
        {entries.length > 0 && (
          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[40px] px-3 py-2 rounded-lg border border-slate-800 bg-[#0C1322] hover:bg-slate-800 text-xs font-medium text-slate-200 flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        )}
      </div>

      {/* Journal Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-800 bg-[#0C1322] p-3">
          <div className="text-xs text-slate-400">Recorded Trades</div>
          <div className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-100">
            {stats.totalTrades}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0C1322] p-3">
          <div className="text-xs text-slate-400">Win Rate / Avg R</div>
          <div className="mt-1 font-mono tabular-nums text-lg font-bold text-sky-400">
            {stats.totalTrades > 0 ? `${stats.winRate.toFixed(1)}%` : '—'}
            {stats.averageRMultiple !== null ? ` · ${stats.averageRMultiple}R` : ''}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0C1322] p-3">
          <div className="text-xs text-slate-400">Net Profit / Loss</div>
          <div
            className={`mt-1 font-mono tabular-nums text-lg font-bold ${
              stats.netPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {formatCurrency(stats.netPnl, true)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0C1322] p-3">
          <div className="text-xs text-slate-400">Max Drawdown</div>
          <div className="mt-1 font-mono tabular-nums text-lg font-bold text-rose-400">
            {formatCurrency(stats.maxDrawdownDollar)}
          </div>
        </div>
      </div>

      {/* Log New Trade Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <h2 className="text-sm font-semibold text-slate-100">Record Executed Trade</h2>
          <button
            type="button"
            onClick={handleFillFromLive}
            className="min-h-[36px] px-3 rounded-lg border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 text-xs font-medium text-sky-300 transition-colors"
          >
            Sync Live Price & ICT Setup
          </button>
        </div>

        {isCooldownActive && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            Capital Protection Cooldown is active — avoid placing new live trades until cooldown ends.
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="text-xs text-slate-400 block mb-1">Direction</label>
            <div className="grid grid-cols-2 gap-1.5">
              {(['UP', 'DOWN'] as const).map((dir) => (
                <button
                  key={dir}
                  type="button"
                  onClick={() => setDirection(dir)}
                  className={`min-h-[44px] rounded-lg border text-xs font-semibold transition-colors ${
                    direction === dir
                      ? dir === 'UP'
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-400'
                        : 'border-rose-500 bg-rose-500/15 text-rose-400'
                      : 'border-slate-800 bg-[#09101D] text-slate-400'
                  }`}
                >
                  {dir}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="j-entry" className="text-xs text-slate-400 block mb-1">
              Entry Price
            </label>
            <input
              id="j-entry"
              type="number"
              step="0.01"
              required
              value={entryPrice}
              onChange={(e) => setEntryPrice(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-lg bg-[#09101D] border border-slate-800 focus:border-sky-500 focus:outline-none text-sm font-mono tabular-nums text-slate-100"
            />
          </div>

          <div>
            <label htmlFor="j-barrier" className="text-xs text-slate-400 block mb-1">
              Barrier Level
            </label>
            <input
              id="j-barrier"
              type="number"
              step="0.01"
              required
              value={barrier}
              onChange={(e) => setBarrier(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-lg bg-[#09101D] border border-slate-800 focus:border-sky-500 focus:outline-none text-sm font-mono tabular-nums text-slate-100"
            />
          </div>

          <div>
            <label htmlFor="j-duration" className="text-xs text-slate-400 block mb-1">
              Duration (min)
            </label>
            <input
              id="j-duration"
              type="number"
              min="1"
              required
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-lg bg-[#09101D] border border-slate-800 focus:border-sky-500 focus:outline-none text-sm font-mono tabular-nums text-slate-100"
            />
          </div>

          <div>
            <label htmlFor="j-stake" className="text-xs text-slate-400 block mb-1">
              Stake ($)
            </label>
            <input
              id="j-stake"
              type="number"
              step="0.01"
              min="0.01"
              required
              value={stake}
              onChange={(e) => setStake(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-lg bg-[#09101D] border border-slate-800 focus:border-sky-500 focus:outline-none text-sm font-mono tabular-nums text-slate-100"
            />
          </div>

          <div>
            <label className="text-xs text-slate-400 block mb-1">Outcome</label>
            <select
              value={outcome}
              onChange={(e) => handleOutcomeChange(e.target.value as TradeOutcome)}
              className="w-full min-h-[44px] px-3 rounded-lg bg-[#09101D] border border-slate-800 focus:border-sky-500 focus:outline-none text-sm text-slate-100"
            >
              <option value="WIN">WIN</option>
              <option value="LOSS">LOSS</option>
              <option value="BREAKEVEN">BREAKEVEN</option>
            </select>
          </div>

          <div>
            <label htmlFor="j-payout" className="text-xs text-slate-400 block mb-1">
              Total Payout ($)
            </label>
            <input
              id="j-payout"
              type="number"
              step="0.01"
              min="0"
              required
              value={payout}
              onChange={(e) => setPayout(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-lg bg-[#09101D] border border-slate-800 focus:border-sky-500 focus:outline-none text-sm font-mono tabular-nums text-slate-100"
            />
          </div>

          <div>
            <label className="text-xs text-slate-400 block mb-1">Computed P&L</label>
            <div className="min-h-[44px] px-3 rounded-lg bg-[#060B14] border border-slate-800 flex items-center text-sm font-mono tabular-nums font-semibold">
              {(() => {
                const pnlPreview = (parseFloat(payout) || 0) - (parseFloat(stake) || 0);
                return (
                  <span className={pnlPreview >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                    {formatCurrency(pnlPreview, true)}
                  </span>
                );
              })()}
            </div>
          </div>
        </div>

        {/* ICT Multi-Timeframe & Fibonacci OTE Metadata Fields */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3 pt-2 border-t border-slate-800/80">
          <div>
            <label htmlFor="j-htf" className="text-xs text-slate-400 block mb-1">
              HTF Bias
            </label>
            <select
              id="j-htf"
              value={htfBias}
              onChange={(e) => setHtfBias(e.target.value)}
              className="w-full min-h-[40px] px-2.5 rounded-lg bg-[#09101D] border border-slate-800 text-xs font-mono text-slate-100"
            >
              <option value="BULLISH">BULLISH</option>
              <option value="BEARISH">BEARISH</option>
              <option value="NEUTRAL">NEUTRAL</option>
            </select>
          </div>

          <div>
            <label htmlFor="j-tf" className="text-xs text-slate-400 block mb-1">
              Entry TF
            </label>
            <select
              id="j-tf"
              value={entryTimeframe}
              onChange={(e) => setEntryTimeframe(e.target.value as ChartInterval)}
              className="w-full min-h-[40px] px-2.5 rounded-lg bg-[#09101D] border border-slate-800 text-xs font-mono uppercase text-slate-100"
            >
              {ALL_CHART_INTERVALS.map((tf) => (
                <option key={tf} value={tf}>
                  {tf}
                </option>
              ))}
            </select>
          </div>

          <div className="col-span-2 sm:col-span-1 lg:col-span-2">
            <label htmlFor="j-setup" className="text-xs text-slate-400 block mb-1">
              ICT Setup Type
            </label>
            <input
              id="j-setup"
              type="text"
              value={ictSetup}
              onChange={(e) => setIctSetup(e.target.value)}
              placeholder="e.g., Sweep + MSS + Fib OTE"
              className="w-full min-h-[40px] px-2.5 rounded-lg bg-[#09101D] border border-slate-800 text-xs text-slate-100"
            />
          </div>

          <div>
            <label htmlFor="j-ote" className="text-xs text-slate-400 block mb-1">
              OTE Entry
            </label>
            <input
              id="j-ote"
              type="number"
              step="0.01"
              value={oteEntry}
              onChange={(e) => setOteEntry(e.target.value)}
              placeholder="70.5%"
              className="w-full min-h-[40px] px-2.5 rounded-lg bg-[#09101D] border border-slate-800 text-xs font-mono text-slate-100"
            />
          </div>

          <div>
            <label htmlFor="j-sl" className="text-xs text-slate-400 block mb-1">
              Stop Loss
            </label>
            <input
              id="j-sl"
              type="number"
              step="0.01"
              value={stopLoss}
              onChange={(e) => setStopLoss(e.target.value)}
              className="w-full min-h-[40px] px-2.5 rounded-lg bg-[#09101D] border border-slate-800 text-xs font-mono text-slate-100"
            />
          </div>

          <div>
            <label htmlFor="j-tp" className="text-xs text-slate-400 block mb-1">
              Target / R:R
            </label>
            <div className="grid grid-cols-2 gap-1">
              <input
                id="j-tp"
                type="number"
                step="0.01"
                value={targetPrice}
                onChange={(e) => setTargetPrice(e.target.value)}
                placeholder="TP"
                className="w-full min-h-[40px] px-2 rounded-lg bg-[#09101D] border border-slate-800 text-xs font-mono text-slate-100"
              />
              <input
                aria-label="R multiple"
                type="number"
                step="0.1"
                value={rMultipleInput}
                onChange={(e) => setRMultipleInput(e.target.value)}
                placeholder="R"
                className="w-full min-h-[40px] px-2 rounded-lg bg-[#09101D] border border-slate-800 text-xs font-mono text-slate-100"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label htmlFor="j-reason" className="text-xs text-slate-400 block mb-1">
              Reason for Entry
            </label>
            <input
              id="j-reason"
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., 15m/5m bearish + 1m BSL sweep + MSS + Fib OTE retracement"
              className="w-full min-h-[44px] px-3 rounded-lg bg-[#09101D] border border-slate-800 focus:border-sky-500 focus:outline-none text-sm text-slate-100"
            />
          </div>

          <div>
            <label htmlFor="j-screen" className="text-xs text-slate-400 block mb-1">
              Screenshot Ref / Link
            </label>
            <input
              id="j-screen"
              type="text"
              value={screenshotRef}
              onChange={(e) => setScreenshotRef(e.target.value)}
              placeholder="e.g., Chart-14:22 or URL"
              className="w-full min-h-[44px] px-3 rounded-lg bg-[#09101D] border border-slate-800 focus:border-sky-500 focus:outline-none text-sm text-slate-100"
            />
          </div>
        </div>

        <div>
          <label htmlFor="j-notes" className="text-xs text-slate-400 block mb-1">
            Execution Notes
          </label>
          <textarea
            id="j-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Record emotions, discipline check, or barrier excursion observations..."
            className="w-full px-3 py-2 rounded-lg bg-[#09101D] border border-slate-800 focus:border-sky-500 focus:outline-none text-sm text-slate-100"
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            className="min-h-[44px] px-5 py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-sm font-semibold flex items-center gap-2 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Save Journal Entry</span>
          </button>
        </div>
      </form>

      {/* Recorded Trades History */}
      <section className="rounded-xl border border-slate-800 bg-[#0C1322] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-100">
            Trade History ({filteredEntries.length})
          </h2>
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#09101D] border border-slate-800">
            {(['ALL', 'WIN', 'LOSS', 'BREAKEVEN'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilterOutcome(f)}
                className={`min-h-[34px] px-2.5 text-xs rounded-md transition-colors whitespace-nowrap ${
                  filterOutcome === f
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {filteredEntries.length === 0 ? (
          <div className="py-10 px-4 text-center text-xs text-slate-500">
            No trades logged yet. Record your first executed trade above to track win rate, R multiple, drawdown, and growth.
          </div>
        ) : (
          <div className="divide-y divide-slate-800/70">
            {filteredEntries.map((item) => (
              <div
                key={item.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-800/25"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`font-mono font-bold ${
                        item.direction === 'UP' ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {item.direction}
                    </span>
                    {item.entryTimeframe && (
                      <>
                        <span className="text-slate-500">·</span>
                        <span className="font-mono uppercase text-sky-300">
                          {item.entryTimeframe}
                        </span>
                      </>
                    )}
                    {item.htfBias && (
                      <>
                        <span className="text-slate-500">·</span>
                        <span className="font-mono text-slate-300">HTF {item.htfBias}</span>
                      </>
                    )}
                    <span className="text-slate-500">·</span>
                    <span className="font-mono text-slate-200">
                      Entry {formatPrice(item.entryPrice)}
                    </span>
                    {item.stopLoss !== null && item.stopLoss !== undefined && (
                      <>
                        <span className="text-slate-500">·</span>
                        <span className="font-mono text-fuchsia-300">
                          SL {formatPrice(item.stopLoss)}
                        </span>
                      </>
                    )}
                    {item.targetPrice !== null && item.targetPrice !== undefined && (
                      <>
                        <span className="text-slate-500">·</span>
                        <span className="font-mono text-emerald-300">
                          TP {formatPrice(item.targetPrice)}
                        </span>
                      </>
                    )}
                    {item.rMultiple !== null && item.rMultiple !== undefined && (
                      <>
                        <span className="text-slate-500">·</span>
                        <span className="font-mono text-sky-400">{item.rMultiple}R</span>
                      </>
                    )}
                    <span className="text-slate-500">·</span>
                    <span className="text-slate-400">{formatMsTimestamp(item.timestamp)}</span>
                  </div>
                  <div className="text-xs text-slate-300">
                    {item.ictSetup ? <strong className="text-slate-200">{item.ictSetup}: </strong> : null}
                    {item.reason}
                  </div>
                  {(item.notes || item.screenshotRef) && (
                    <div className="text-[11px] text-slate-400">
                      {item.screenshotRef && (
                        <span className="font-mono text-sky-400 mr-2">
                          Ref: {item.screenshotRef}
                        </span>
                      )}
                      {item.notes}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                  <div className="text-right font-mono tabular-nums">
                    <div
                      className={`text-sm font-bold ${
                        item.pnl > 0
                          ? 'text-emerald-400'
                          : item.pnl < 0
                            ? 'text-rose-400'
                            : 'text-slate-300'
                      }`}
                    >
                      {formatCurrency(item.pnl, true)}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {item.outcome} · Stake {formatCurrency(item.stake)} / Pay {formatCurrency(item.payout)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteEntry(item.id)}
                    aria-label="Delete trade entry"
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-800 hover:border-rose-500/40 hover:text-rose-400 text-slate-400 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
