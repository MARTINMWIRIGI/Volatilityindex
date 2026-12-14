import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Clock,
  ShieldAlert,
} from 'lucide-react';
import type {
  IctAnalysisSnapshot,
  IctSignalEvaluation,
  MtfIctSnapshot,
  MtfSignalEvaluation,
} from '../types/ict';
import type {
  ChartInterval,
  ConnectionStatus,
  IndicatorSnapshot,
  InstrumentInfo,
  NavTab,
  OhlcCandle,
  PriceActionAnalysis,
  SignalEvaluation,
  TickData,
  TurboConfig,
} from '../types/trading';
import { formatEpochTime, formatPrice } from '../utils/format';
import { LazyChart } from './LazyChart';

interface DashboardViewProps {
  status: ConnectionStatus;
  isStale: boolean;
  isOnline: boolean;
  errorMessage: string | null;
  instrument: InstrumentInfo | null;
  latestTick: TickData | null;
  previousTickQuote: number | null;
  candlesByInterval: Record<ChartInterval, OhlcCandle[]>;
  chartInterval: ChartInterval;
  onChartIntervalChange: (interval: ChartInterval) => void;
  indicators: IndicatorSnapshot;
  priceAction: PriceActionAnalysis;
  signal: SignalEvaluation;
  ict: IctAnalysisSnapshot;
  ictSignal: IctSignalEvaluation;
  mtf: MtfIctSnapshot;
  mtfSignal: MtfSignalEvaluation;
  turboConfig: TurboConfig;
  isCooldownActive: boolean;
  cooldownReason: string | null;
  onNavigate: (tab: NavTab) => void;
}

export function DashboardView({
  status,
  isStale,
  isOnline,
  errorMessage,
  instrument,
  latestTick,
  previousTickQuote,
  candlesByInterval,
  chartInterval,
  onChartIntervalChange,
  priceAction,
  signal,
  ict,
  ictSignal,
  mtf,
  mtfSignal,
  turboConfig,
  isCooldownActive,
  cooldownReason,
  onNavigate,
}: DashboardViewProps) {
  const livePrice = latestTick?.quote ?? null;
  const tickDelta =
    livePrice !== null && previousTickQuote !== null ? livePrice - previousTickQuote : 0;

  // Primary decision combines MTF & 1m ICT safety: WAIT whenever feed is unhealthy/offline or setup incomplete
  const effectiveDecision =
    mtfSignal.decision !== 'WAIT / NO TRADE'
      ? mtfSignal.decision
      : ictSignal.decision;

  const isUp = effectiveDecision === 'ENTER UP';
  const isDown = effectiveDecision === 'ENTER DOWN';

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
  const fibOte = mtfSignal.activeFibOte ?? mtf.primaryFibOte;

  return (
    <div className="space-y-4">
      {/* Offline / Feed Alert Banner */}
      {(!isOnline || errorMessage || isStale || status !== 'LIVE') && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 flex items-start gap-3 text-xs sm:text-sm text-amber-200">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="font-semibold">
              {!isOnline
                ? 'Offline Mode — Cached Workspace Active'
                : status === 'LIVE' && isStale
                  ? 'Stale Market Feed'
                  : `Deriv Feed: ${status}`}
            </div>
            <p className="text-amber-200/80">
              {errorMessage ||
                'Directional trade signals remain locked to WAIT until live 1s streaming resumes.'}
            </p>
          </div>
        </div>
      )}

      {isCooldownActive && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 flex items-start gap-3 text-xs sm:text-sm text-rose-200">
          <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">Capital Protection Cooldown Active: </span>
            <span>{cooldownReason || 'Daily loss limit reached. Stand aside.'}</span>
          </div>
        </div>
      )}

      {/* Priority Hero Strip: Live Price + Recommendation + HTF Bias + Fib OTE */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Live Price & Market Session */}
        <section className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#0C1322] p-4 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs text-slate-400">
                {instrument ? instrument.displayName : 'Volatility 100 (1s) Index'}
              </div>
              <div className="mt-1 flex items-baseline gap-2.5 font-mono tabular-nums">
                <span
                  className={`text-3xl sm:text-4xl font-bold tracking-tight ${
                    tickDelta > 0
                      ? 'text-emerald-400'
                      : tickDelta < 0
                        ? 'text-rose-400'
                        : 'text-slate-100'
                  }`}
                >
                  {formatPrice(livePrice)}
                </span>
                {previousTickQuote !== null && livePrice !== null && (
                  <span
                    className={`text-xs font-semibold ${
                      tickDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {tickDelta >= 0 ? '+' : ''}
                    {tickDelta.toFixed(2)}
                  </span>
                )}
              </div>
            </div>

            <div className="text-right text-xs font-mono tabular-nums text-slate-400">
              <div className="text-slate-200 font-semibold">
                {!isOnline ? 'OFFLINE' : isStale ? 'STALE' : status}
              </div>
              <div className="mt-0.5">Update: {formatEpochTime(latestTick?.epoch)}</div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-800/80 text-xs">
            <div>
              <div className="text-slate-400">HTF Directional Bias</div>
              <div
                className={`mt-0.5 font-mono font-bold ${
                  mtf.htfBias === 'BULLISH'
                    ? 'text-emerald-400'
                    : mtf.htfBias === 'BEARISH'
                      ? 'text-rose-400'
                      : 'text-amber-400'
                }`}
              >
                {mtf.htfBias}
              </div>
              <div className="text-[11px] text-slate-500 truncate">{mtf.alignmentSummary}</div>
            </div>

            <div>
              <div className="text-slate-400">Market Window (24/7 Synthetic)</div>
              <div className="mt-0.5 font-mono font-semibold text-slate-200 truncate">
                {ict.referenceLevels.utcSessionLabel.replace(' Reference', '')}
              </div>
              <div className="text-[11px] font-mono text-slate-500">
                PDH {formatPrice(mtf.referenceLevels.pdh)} · PDL {formatPrice(mtf.referenceLevels.pdl)}
              </div>
            </div>
          </div>
        </section>

        {/* Clear Trade Recommendation + Fib OTE + Confluence */}
        <section
          className={`lg:col-span-7 rounded-xl border ${tone.border} bg-[#0C1322] p-4 flex flex-col justify-between gap-3`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className={`w-12 h-12 rounded-xl border ${tone.border} ${tone.bg} flex items-center justify-center shrink-0`}
              >
                <DecisionIcon className={`w-6 h-6 ${tone.text}`} />
              </div>
              <div>
                <div className="text-xs text-slate-400">
                  ICT Multi-Timeframe Recommendation
                </div>
                <div className="flex flex-wrap items-baseline gap-3">
                  <span className={`text-2xl sm:text-3xl font-bold tracking-tight ${tone.text}`}>
                    {effectiveDecision}
                  </span>
                  <span className="font-mono text-xs sm:text-sm font-semibold text-sky-400">
                    Confluence: {mtfSignal.confluenceScore}/100
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('signals')}
                className="min-h-[40px] px-3 rounded-lg border border-slate-700 hover:bg-slate-800 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap"
              >
                Full Checklist
              </button>
              <button
                type="button"
                onClick={() => onNavigate('mtf')}
                className="min-h-[40px] px-3 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap"
              >
                MTF Matrix
              </button>
            </div>
          </div>

          <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
            {mtfSignal.setupExplanation}
          </p>

          {/* Compact ICT Setup & Fib OTE Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-slate-800/80 text-xs font-mono tabular-nums">
            <div className="rounded-lg bg-[#09101D] border border-slate-800 p-2.5">
              <div className="font-sans text-slate-400">ICT Setup</div>
              <div className="mt-0.5 font-semibold text-slate-100 truncate">
                {mtfSignal.setupLabel}
              </div>
            </div>

            <div className="rounded-lg bg-[#09101D] border border-slate-800 p-2.5">
              <div className="font-sans text-slate-400">Fib OTE (62%–79%)</div>
              <div className="mt-0.5 font-semibold text-sky-300">
                {fibOte
                  ? `${formatPrice(fibOte.oteLow)}–${formatPrice(fibOte.oteHigh)}`
                  : 'Waiting leg'}
              </div>
            </div>

            <div className="rounded-lg bg-[#09101D] border border-slate-800 p-2.5">
              <div className="font-sans text-slate-400">Stop / Invalid.</div>
              <div className="mt-0.5 font-semibold text-fuchsia-300">
                {formatPrice(mtfSignal.stopLoss)}
              </div>
            </div>

            <div className="rounded-lg bg-[#09101D] border border-slate-800 p-2.5">
              <div className="font-sans text-slate-400">Target 1 / R:R</div>
              <div className="mt-0.5 font-semibold text-emerald-400">
                {formatPrice(mtfSignal.target1)}
                {mtfSignal.riskRewardRatio ? ` (1:${mtfSignal.riskRewardRatio})` : ''}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Live Candlestick Chart (Lazy Loaded) */}
      <LazyChart
        candles1m={candlesByInterval['1m']}
        candles5m={candlesByInterval['5m']}
        candles15m={candlesByInterval['15m']}
        candlesByInterval={candlesByInterval}
        interval={chartInterval}
        onIntervalChange={onChartIntervalChange}
        nearestSupport={priceAction.nearestSupport}
        nearestResistance={priceAction.nearestResistance}
        barrierPrice={signal.barrierEvaluation.relevantBarrierPrice}
        barrierDirection={turboConfig.direction}
        ict={ict}
        ictSignal={ictSignal}
        mtf={mtf}
        mtfSignal={mtfSignal}
        heightClass="h-[360px] sm:h-[440px]"
      />
    </div>
  );
}
