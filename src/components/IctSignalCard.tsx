import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Check,
  Clock,
  Minus,
  X,
} from 'lucide-react';
import type { IctAnalysisSnapshot, IctSignalEvaluation } from '../types/ict';
import { formatEpochTime, formatMsTimestamp, formatPrice } from '../utils/format';

interface IctSignalCardProps {
  ict: IctAnalysisSnapshot;
  ictSignal: IctSignalEvaluation;
  onOpenAnalysis: () => void;
  onOpenTurboSetup: () => void;
}

export function IctSignalCard({
  ict,
  ictSignal,
  onOpenAnalysis,
  onOpenTurboSetup,
}: IctSignalCardProps) {
  const isUp = ictSignal.decision === 'ENTER UP';
  const isDown = ictSignal.decision === 'ENTER DOWN';

  const tone = isUp
    ? {
        border: 'border-emerald-500/40',
        bg: 'bg-emerald-500/10',
        text: 'text-emerald-400',
        Icon: ArrowUpRight,
      }
    : isDown
      ? {
          border: 'border-rose-500/40',
          bg: 'bg-rose-500/10',
          text: 'text-rose-400',
          Icon: ArrowDownRight,
        }
      : {
          border: 'border-amber-500/40',
          bg: 'bg-amber-500/10',
          text: 'text-amber-400',
          Icon: Clock,
        };

  const DecisionIcon = tone.Icon;

  return (
    <section className={`rounded-xl border ${tone.border} bg-[#0C1322] p-4 space-y-4`}>
      {/* Header row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className={`w-12 h-12 rounded-xl border ${tone.border} ${tone.bg} flex items-center justify-center shrink-0`}
          >
            <DecisionIcon className={`w-6 h-6 ${tone.text}`} />
          </div>
          <div>
            <div className="text-xs text-slate-400">
              ICT Multi-Timeframe Decision · {ictSignal.candleTimeframe} Entry ·{' '}
              {formatMsTimestamp(ictSignal.signalTimestampMs)}
            </div>
            <div className="flex flex-wrap items-baseline gap-2.5">
              <span className={`text-xl sm:text-2xl font-bold tracking-tight ${tone.text}`}>
                {ictSignal.decision}
              </span>
              <span className="text-xs font-mono text-slate-300">
                Setup Bias: {ictSignal.setupDirection}
              </span>
              <span className="text-xs font-mono text-sky-400">
                Confluence: {ictSignal.confluenceScore}/100
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenAnalysis}
            className="min-h-[40px] px-3 py-2 rounded-lg border border-slate-700 hover:bg-slate-800 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
          >
            ICT Filters & History
          </button>
          <button
            type="button"
            onClick={onOpenTurboSetup}
            className="min-h-[40px] px-3 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            Barrier Settings
          </button>
        </div>
      </div>

      {/* Explicit Reason / Missing Condition */}
      <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3 text-xs sm:text-sm text-slate-100 leading-relaxed">
        {ictSignal.missingConditionReason}
      </div>

      {/* Active User Filter Overrides Banner */}
      {ictSignal.activeFilterOverrides.length > 0 && (
        <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">
          <span className="font-semibold">Custom ICT Rules Active: </span>
          <span>{ictSignal.activeFilterOverrides.join(' · ')}</span>
        </div>
      )}

      {/* Multi-Timeframe Context Strip (15m / 5m / 1m) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
        {[ict.timeframe15m, ict.timeframe5m, ict.timeframe1m].map((tf) => (
          <div
            key={tf.timeframe}
            className="rounded-lg bg-[#09101D] border border-slate-800 p-2.5 space-y-0.5"
          >
            <div className="flex items-center justify-between font-mono">
              <span className="font-semibold text-slate-200">{tf.timeframe} Context</span>
              <span
                className={`font-bold ${
                  tf.bias === 'BULLISH'
                    ? 'text-emerald-400'
                    : tf.bias === 'BEARISH'
                      ? 'text-rose-400'
                      : 'text-amber-400'
                }`}
              >
                {tf.bias}
              </span>
            </div>
            <div className="text-slate-400 truncate">{tf.structureLabel}</div>
          </div>
        ))}
      </div>

      {/* Key Price Levels Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs font-mono tabular-nums">
        <div className="rounded-lg bg-[#09101D] border border-slate-800 p-2.5">
          <div className="font-sans text-slate-400">Market Price</div>
          <div className="mt-0.5 font-semibold text-slate-100">
            {formatPrice(ictSignal.marketPrice)}
          </div>
        </div>

        <div className="rounded-lg bg-[#09101D] border border-slate-800 p-2.5">
          <div className="font-sans text-slate-400">Proposed Entry Zone</div>
          <div className="mt-0.5 font-semibold text-sky-300">
            {ictSignal.proposedEntryZone
              ? `${formatPrice(ictSignal.proposedEntryZone.low)}–${formatPrice(ictSignal.proposedEntryZone.high)}`
              : 'No active zone'}
          </div>
        </div>

        <div className="rounded-lg bg-[#09101D] border border-slate-800 p-2.5">
          <div className="font-sans text-slate-400">PA Invalidation Level</div>
          <div className="mt-0.5 font-semibold text-fuchsia-300">
            {formatPrice(ictSignal.invalidationLevel)}
          </div>
        </div>

        <div className="rounded-lg bg-[#09101D] border border-slate-800 p-2.5">
          <div className="font-sans text-slate-400">Deriv Turbo Barrier</div>
          <div
            className={`mt-0.5 font-semibold ${
              ictSignal.barrierClearanceStatus === 'ADEQUATE'
                ? 'text-amber-300'
                : 'text-rose-400'
            }`}
          >
            {formatPrice(ictSignal.barrierPrice)} (
            {ictSignal.barrierDistancePoints !== null
              ? `${ictSignal.barrierDistancePoints.toFixed(2)} pts`
              : '—'}
            )
          </div>
        </div>

        <div className="rounded-lg bg-[#09101D] border border-slate-800 p-2.5">
          <div className="font-sans text-slate-400">Liquidity Sweep</div>
          <div className="mt-0.5 font-semibold text-amber-400">
            {formatPrice(ictSignal.sweepLevel)}
          </div>
        </div>

        <div className="rounded-lg bg-[#09101D] border border-slate-800 p-2.5">
          <div className="font-sans text-slate-400">MSS / CHOCH Level</div>
          <div className="mt-0.5 font-semibold text-slate-200">
            {formatPrice(ictSignal.mssLevel)}
          </div>
        </div>

        <div className="rounded-lg bg-[#09101D] border border-slate-800 p-2.5">
          <div className="font-sans text-slate-400">Liquidity Target</div>
          <div className="mt-0.5 font-semibold text-emerald-400">
            {formatPrice(ictSignal.liquidityTarget)}
          </div>
        </div>

        <div className="rounded-lg bg-[#09101D] border border-slate-800 p-2.5">
          <div className="font-sans text-slate-400">Next Opposing Liq.</div>
          <div className="mt-0.5 font-semibold text-slate-300">
            {formatPrice(ictSignal.nextOpposingLiquidity)}
          </div>
        </div>
      </div>

      {/* FVG, Dealing Range & HTF Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs border-t border-slate-800/80 pt-3">
        <div className="space-y-1">
          <div className="font-semibold text-slate-200">FVG & Retracement Status</div>
          {ictSignal.activeFvg ? (
            <p className="font-mono text-slate-300">
              {ictSignal.activeFvg.direction} FVG {formatPrice(ictSignal.activeFvg.low)}–
              {formatPrice(ictSignal.activeFvg.high)} ·{' '}
              {ictSignal.activeFvg.status.replace('_', ' ')} (
              {ictSignal.activeFvg.mitigatedPercent.toFixed(0)}%)
            </p>
          ) : (
            <p className="text-slate-400">No unmitigated 1m FVG active in recent window.</p>
          )}
          <p className="text-slate-400">
            HTF Alignment:{' '}
            <strong className="text-slate-200">{ictSignal.htfAlignment.replace('_', ' ')}</strong> ·{' '}
            {ictSignal.htfSummary}
          </p>
          {ictSignal.oteConfluenceActive && (
            <p className="text-teal-300">
              Secondary Confluence: Spot inside 61.8%–78.6% OTE zone.
            </p>
          )}
        </div>

        <div className="space-y-1">
          <div className="font-semibold text-slate-200">Setup Expiry & Invalidation</div>
          <p className="text-slate-300">{ictSignal.setupExpiryCondition}</p>
          <p className="text-slate-400">
            Closed 1m Signal Bar: {formatEpochTime(ictSignal.signalCandleEpoch)} · Dealing Range:{' '}
            {ict.dealingRange ? ict.dealingRange.currentZone : 'Unavailable'}
          </p>
        </div>
      </div>

      {/* 7-Rule ICT Condition Checklist */}
      <div className="border-t border-slate-800/80 pt-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-200">
            ICT Rule Checklist ({ictSignal.setupDirection} Evaluation)
          </span>
          <span className="text-slate-400">
            Confluence score ({ictSignal.confluenceScore}/100) never overrides a failed mandatory condition.
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {ictSignal.checklist.map((item) => {
            const st = item.activeStatus;
            return (
              <div
                key={item.id}
                className="rounded-lg bg-[#09101D] border border-slate-800 px-3 py-2 flex items-start justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-medium text-slate-200">{item.label}</div>
                  <div className="text-[11px] text-slate-400 truncate">{item.detail}</div>
                </div>
                <span
                  className={`font-mono text-[11px] font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
                    st === 'CONFIRMED'
                      ? 'text-emerald-400'
                      : st === 'NOT APPLICABLE'
                        ? 'text-slate-400'
                        : 'text-rose-400'
                  }`}
                >
                  {st === 'CONFIRMED' ? (
                    <Check className="w-3 h-3" />
                  ) : st === 'NOT APPLICABLE' ? (
                    <Minus className="w-3 h-3" />
                  ) : (
                    <X className="w-3 h-3" />
                  )}
                  {st}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Deriv Turbo Barrier Risk Safeguard */}
      <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 px-3 py-2 flex items-start gap-2 text-[11px] text-amber-200/90">
        <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
        <span>
          {ictSignal.barrierRiskNote} Heuristic confluence scores are analytical alignment meters, not win probabilities, and synthetic index price action does not represent real exchange order flow.
        </span>
      </div>
    </section>
  );
}
