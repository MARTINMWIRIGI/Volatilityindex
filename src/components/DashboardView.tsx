import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Clock,
  ShieldAlert,
  ShieldCheck,
  XCircle,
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
  historicalWinRate: number | null;
  historicalSampleCount: number;
  onNavigate: (tab: NavTab) => void;
}

function biasColor(bias: string): string {
  if (bias === 'BULLISH') return 'text-emerald-400';
  if (bias === 'BEARISH') return 'text-rose-400';
  return 'text-amber-400';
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
  historicalWinRate,
  historicalSampleCount,
  onNavigate,
}: DashboardViewProps) {
  const livePrice = latestTick?.quote ?? null;
  const tickDelta =
    livePrice !== null && previousTickQuote !== null ? livePrice - previousTickQuote : 0;

  const isEnterUp = mtfSignal.primaryDecision === 'ENTER' && mtfSignal.direction === 'UP';
  const isEnterDown = mtfSignal.primaryDecision === 'ENTER' && mtfSignal.direction === 'DOWN';
  const isNoTrade = mtfSignal.primaryDecision === 'NO TRADE';

  const tone = isEnterUp
    ? {
        border: 'border-emerald-500/40',
        bg: 'bg-emerald-500/10',
        text: 'text-emerald-400',
        Icon: ArrowUpRight,
      }
    : isEnterDown
      ? {
          border: 'border-rose-500/40',
          bg: 'bg-rose-500/10',
          text: 'text-rose-400',
          Icon: ArrowDownRight,
        }
      : isNoTrade
        ? {
            border: 'border-slate-700',
            bg: 'bg-slate-800/40',
            text: 'text-slate-300',
            Icon: XCircle,
          }
        : {
            border: 'border-amber-500/40',
            bg: 'bg-amber-500/10',
            text: 'text-amber-400',
            Icon: Clock,
          };

  const DecisionIcon = tone.Icon;
  const htfAnalysis = mtf.htfAnalysis;
  const plan = mtfSignal.tradePlan;

  const htfTimeframes: ('1w' | '1d' | '4h' | '1h')[] = ['1w', '1d', '4h', '1h'];
  const ltfTimeframes: ('15m' | '5m' | '1m')[] = ['15m', '5m', '1m'];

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
                'Directional entries remain locked to NO TRADE / WAIT until live 1s streaming resumes.'}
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

      {/* Priority Hero Strip: Live Price + HTF Narrative + Primary Trade Decision */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Live Price, Session, Explicit HTF (1W/1D/4H/1H) & LTF (15M/5M/1M) Breakdown */}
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
              <div className="mt-0.5">{formatEpochTime(latestTick?.epoch)}</div>
            </div>
          </div>

          {/* Explicit 1W / 1D / 4H / 1H Bias Strip */}
          <div className="pt-2.5 border-t border-slate-800/80 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-400 font-medium">Higher-Timeframe Bias</span>
              <span className={`font-mono font-bold ${biasColor(mtf.htfBias)}`}>
                {mtf.htfBias} · {htfAnalysis.marketPhase}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5 font-mono tabular-nums">
              {htfTimeframes.map((tf) => {
                const b = mtf.byTimeframe[tf].bias;
                return (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => {
                      onChartIntervalChange(tf);
                      onNavigate('mtf');
                    }}
                    className="rounded-lg bg-[#09101D] border border-slate-800 hover:border-slate-700 px-2 py-1.5 text-left transition-colors"
                  >
                    <div className="text-[10px] text-slate-500 uppercase">{tf}</div>
                    <div className={`text-[11px] font-bold truncate ${biasColor(b)}`}>{b}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Explicit 15M / 5M / 1M Execution Strip */}
          <div className="pt-2 border-t border-slate-800/80 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-400 font-medium">LTF Execution Alignment</span>
              <span className="font-mono text-[11px] text-slate-300 truncate max-w-[190px]">
                {ict.referenceLevels.utcSessionLabel.replace(' Reference', '')}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5 font-mono tabular-nums">
              {ltfTimeframes.map((tf) => {
                const row = mtf.matrix.find((r) => r.timeframe === tf);
                const b = row?.bias ?? 'NEUTRAL';
                const sup = row?.supportsPrimaryIdea ?? 'NEUTRAL';
                return (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => onChartIntervalChange(tf)}
                    className="rounded-lg bg-[#09101D] border border-slate-800 hover:border-slate-700 px-2 py-1.5 text-left transition-colors"
                  >
                    <div className="flex items-center justify-between text-[10px] text-slate-500 uppercase">
                      <span>{tf}</span>
                      <span
                        className={
                          sup === 'SUPPORTS'
                            ? 'text-emerald-400'
                            : sup === 'CONFLICTS'
                              ? 'text-rose-400'
                              : 'text-slate-500'
                        }
                      >
                        {sup === 'SUPPORTS' ? 'SYNC' : sup === 'CONFLICTS' ? 'CONF' : 'NEUT'}
                      </span>
                    </div>
                    <div className={`text-[11px] font-bold truncate ${biasColor(b)}`}>{b}</div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Right: Primary Trade Decision (ENTER / WAIT / NO TRADE) + Trade Plan + Separate Metrics */}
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
                <div className="text-xs text-slate-400 flex flex-wrap items-center gap-2">
                  <span>Top-Down Trade Decision</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={`font-mono font-semibold inline-flex items-center gap-1 ${
                      mtfSignal.riskValidation.passed ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Risk Gate: {mtfSignal.riskValidation.passed ? 'PASSED' : 'REJECTED'}
                  </span>
                </div>
                <div className="flex flex-wrap items-baseline gap-3">
                  <span className={`text-2xl sm:text-3xl font-bold tracking-tight ${tone.text}`}>
                    {mtfSignal.actionLabel}
                  </span>
                  <span className="font-mono text-xs sm:text-sm font-semibold text-sky-400">
                    Setup Quality: {mtfSignal.confluenceScore}/100 ({mtfSignal.setupTier})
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
                Trade Setup
              </button>
              <button
                type="button"
                onClick={() => onNavigate('mtf')}
                className="min-h-[40px] px-3 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap"
              >
                ICT Narrative
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
              {mtfSignal.setupExplanation}
            </p>
            <p className="text-[11px] text-slate-400">
              <span className="font-semibold text-slate-300">Next Expected Setup:</span>{' '}
              {mtfSignal.nextExpectedSetup}
            </p>
          </div>

          {/* Exact Trade Plan Strip (or Developing POI Preview) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-slate-800/80 text-xs font-mono tabular-nums">
            <div className="rounded-lg bg-[#09101D] border border-slate-800 p-2.5">
              <div className="font-sans text-slate-400">Entry Zone (Pref)</div>
              <div className="mt-0.5 font-semibold text-sky-300">
                {plan
                  ? `${formatPrice(plan.entryZoneMin)}–${formatPrice(plan.entryZoneMax)}`
                  : mtfSignal.entryZone
                    ? `${formatPrice(mtfSignal.entryZone.low)}–${formatPrice(mtfSignal.entryZone.high)}`
                    : 'Waiting LTF'}
              </div>
              {plan && (
                <div className="text-[11px] text-slate-400">Pref {formatPrice(plan.preferredEntry)}</div>
              )}
            </div>

            <div className="rounded-lg bg-[#09101D] border border-slate-800 p-2.5">
              <div className="font-sans text-slate-400">Stop Loss / Inv</div>
              <div className="mt-0.5 font-semibold text-fuchsia-300">
                {formatPrice(plan?.stopLoss ?? mtfSignal.stopLoss)}
              </div>
              {plan && (
                <div className="text-[11px] text-slate-400">Risk {plan.riskPoints.toFixed(2)} pts</div>
              )}
            </div>

            <div className="rounded-lg bg-[#09101D] border border-slate-800 p-2.5">
              <div className="font-sans text-slate-400">Targets (T1 / T2)</div>
              <div className="mt-0.5 font-semibold text-emerald-400">
                {formatPrice(plan?.target1 ?? mtfSignal.target1)}
                {(plan?.target2 ?? mtfSignal.target2) !== null
                  ? ` / ${formatPrice(plan?.target2 ?? mtfSignal.target2)}`
                  : ''}
              </div>
              {plan && (
                <div className="text-[11px] text-slate-400">
                  R:R 1:{plan.rrTarget1} (min 1:{plan.rrAtZoneMax})
                </div>
              )}
            </div>

            <div className="rounded-lg bg-[#09101D] border border-slate-800 p-2.5">
              <div className="font-sans text-slate-400">Historical Win Rate</div>
              <div className="mt-0.5 font-semibold text-slate-100">
                {historicalWinRate !== null ? `${historicalWinRate.toFixed(1)}%` : '—'}
              </div>
              <div className="font-sans text-[10px] text-slate-500 truncate">
                {historicalSampleCount > 0
                  ? `n=${historicalSampleCount} (Not confluence %)`
                  : 'Needs closed history'}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* HTF Market Narrative & Active Institutional Pools Summary */}
      <section className="rounded-xl border border-slate-800 bg-[#0C1322] p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="rounded-lg bg-[#09101D] border border-slate-800 p-2.5">
          <div className="text-slate-400">Draw on Liquidity (DOL)</div>
          <div className="mt-0.5 font-mono font-semibold text-slate-100 truncate">
            {htfAnalysis.nearestDrawOnLiquidity.label}
          </div>
          <div className="text-[11px] text-slate-400 truncate">
            {htfAnalysis.nearestDrawOnLiquidity.targetPrice !== null
              ? `${formatPrice(htfAnalysis.nearestDrawOnLiquidity.targetPrice)} · ${htfAnalysis.nearestDrawOnLiquidity.direction}`
              : 'Waiting structural pool'}
          </div>
        </div>

        <div className="rounded-lg bg-[#09101D] border border-slate-800 p-2.5">
          <div className="text-slate-400">Dealing Range & Zone</div>
          <div className="mt-0.5 font-mono font-semibold text-slate-100">
            {htfAnalysis.premiumDiscountZone}
          </div>
          <div className="text-[11px] font-mono text-slate-400 truncate">
            {htfAnalysis.activeDealingRange
              ? `EQ ${formatPrice(htfAnalysis.activeDealingRange.equilibrium)}`
              : 'Range pending'}
          </div>
        </div>

        <div className="rounded-lg bg-[#09101D] border border-slate-800 p-2.5">
          <div className="text-slate-400">Active HTF POIs & Confluences</div>
          <div className="mt-0.5 font-mono font-semibold text-sky-300">
            FVG {htfAnalysis.importantFvgs.length} · OB {htfAnalysis.importantOrderBlocks.length} · FVG+OB{' '}
            {htfAnalysis.fvgObConfluences.length}
          </div>
          <div className="text-[11px] text-slate-400 truncate">
            {htfAnalysis.latestBosMss?.explanation ?? 'Monitoring structure'}
          </div>
        </div>

        <div className="rounded-lg bg-[#09101D] border border-slate-800 p-2.5">
          <div className="text-slate-400">Key Weekly / Daily Pools</div>
          <div className="mt-0.5 font-mono font-semibold text-slate-200 truncate">
            PDH {formatPrice(mtf.referenceLevels.pdh)} · PDL {formatPrice(mtf.referenceLevels.pdl)}
          </div>
          <div className="text-[11px] font-mono text-slate-400 truncate">
            PWH {formatPrice(mtf.referenceLevels.pwh)} · PWL {formatPrice(mtf.referenceLevels.pwl)}
          </div>
        </div>
      </section>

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
