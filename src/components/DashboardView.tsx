import { AlertTriangle, ArrowDownRight, ArrowUpRight, Clock, ShieldAlert } from 'lucide-react';
import type { IctAnalysisSnapshot, IctSignalEvaluation } from '../types/ict';
import type {
  ChartInterval,
  ConnectionStatus,
  IndicatorSnapshot,
  InstrumentInfo,
  OhlcCandle,
  PriceActionAnalysis,
  SignalEvaluation,
  TickData,
  TurboConfig,
} from '../types/trading';
import { formatEpochTime, formatPrice } from '../utils/format';
import { CandlestickChart } from './CandlestickChart';
import { IctSignalCard } from './IctSignalCard';

interface DashboardViewProps {
  status: ConnectionStatus;
  isStale: boolean;
  errorMessage: string | null;
  instrument: InstrumentInfo | null;
  latestTick: TickData | null;
  previousTickQuote: number | null;
  candles1m: OhlcCandle[];
  candles5m: OhlcCandle[];
  candles15m: OhlcCandle[];
  chartInterval: ChartInterval;
  onChartIntervalChange: (interval: ChartInterval) => void;
  indicators: IndicatorSnapshot;
  priceAction: PriceActionAnalysis;
  signal: SignalEvaluation;
  ict: IctAnalysisSnapshot;
  ictSignal: IctSignalEvaluation;
  turboConfig: TurboConfig;
  isCooldownActive: boolean;
  cooldownReason: string | null;
  onOpenTurboSetup: () => void;
  onLogTradeFromSignal: () => void;
  onOpenAnalysis: () => void;
}

export function DashboardView({
  status,
  isStale,
  errorMessage,
  instrument,
  latestTick,
  previousTickQuote,
  candles1m,
  candles5m,
  candles15m,
  chartInterval,
  onChartIntervalChange,
  indicators,
  priceAction,
  signal,
  ict,
  ictSignal,
  turboConfig,
  isCooldownActive,
  cooldownReason,
  onOpenTurboSetup,
  onLogTradeFromSignal,
  onOpenAnalysis,
}: DashboardViewProps) {
  const livePrice = latestTick?.quote ?? null;
  const tickDelta =
    livePrice !== null && previousTickQuote !== null ? livePrice - previousTickQuote : 0;

  const decisionStyles =
    signal.decision === 'UP'
      ? {
          border: 'border-emerald-500/40',
          bg: 'bg-emerald-500/10',
          text: 'text-emerald-400',
          label: 'UP',
          Icon: ArrowUpRight,
        }
      : signal.decision === 'DOWN'
        ? {
            border: 'border-rose-500/40',
            bg: 'bg-rose-500/10',
            text: 'text-rose-400',
            label: 'DOWN',
            Icon: ArrowDownRight,
          }
        : {
            border: 'border-amber-500/40',
            bg: 'bg-amber-500/10',
            text: 'text-amber-400',
            label: 'WAIT',
            Icon: Clock,
          };

  const DecisionIcon = decisionStyles.Icon;

  return (
    <div className="space-y-4">
      {/* Feed Alert / Cooldown Warning */}
      {(errorMessage || isStale || status !== 'LIVE') && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 flex items-start gap-3 text-xs sm:text-sm text-amber-200">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="font-semibold">
              {status === 'LIVE' && isStale
                ? 'Stale Market Data Detected'
                : `Feed Status: ${status}`}
            </div>
            <p className="text-amber-200/80">
              {errorMessage ||
                'Directional recommendations are locked to WAIT until live 1-second tick streaming and historical candles stabilize.'}
            </p>
          </div>
        </div>
      )}

      {isCooldownActive && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 flex items-start gap-3 text-xs sm:text-sm text-rose-200">
          <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">Capital Protection Cooldown Active: </span>
            <span>{cooldownReason || 'Daily risk limit reached. Stand aside from new entries.'}</span>
          </div>
        </div>
      )}

      {/* Prominent ICT Multi-Timeframe Entry Signal Card */}
      <IctSignalCard
        ict={ict}
        ictSignal={ictSignal}
        onOpenAnalysis={onOpenAnalysis}
        onOpenTurboSetup={onOpenTurboSetup}
      />

      {/* Top Row: Live Price Anchor + Classic 1m Turbo Indicator Signal */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Live Price & Structure Summary */}
        <section className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#0C1322] p-4 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs text-slate-400">
                {instrument ? instrument.displayName : 'Resolving Volatility 100 (1s)...'}
              </div>
              <div className="mt-1 flex items-baseline gap-3 font-mono tabular-nums">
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
              <div>Symbol: {instrument?.symbol ?? '—'}</div>
              <div className="mt-0.5">Tick: {formatEpochTime(latestTick?.epoch)}</div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-3 pt-3 border-t border-slate-800/80 text-xs">
            <div>
              <div className="text-slate-400">1m Market Trend</div>
              <div
                className={`mt-0.5 font-semibold ${
                  priceAction.structureTrend === 'BULLISH'
                    ? 'text-emerald-400'
                    : priceAction.structureTrend === 'BEARISH'
                      ? 'text-rose-400'
                      : 'text-amber-400'
                }`}
              >
                {priceAction.structureTrend}
              </div>
            </div>
            <div>
              <div className="text-slate-400">Last Closed 1m</div>
              <div
                className={`mt-0.5 font-semibold ${
                  priceAction.lastCandleDirection === 'BULLISH'
                    ? 'text-emerald-400'
                    : priceAction.lastCandleDirection === 'BEARISH'
                      ? 'text-rose-400'
                      : 'text-slate-300'
                }`}
              >
                {priceAction.lastCandleDirection}
              </div>
            </div>
            <div>
              <div className="text-slate-400">Volatility (ATR 14)</div>
              <div className="mt-0.5 font-mono tabular-nums font-semibold text-slate-100">
                {formatPrice(indicators.atr14)} pts ({indicators.volatilityRegime})
              </div>
            </div>
            <div>
              <div className="text-slate-400">Momentum</div>
              <div className="mt-0.5 font-semibold text-slate-100 truncate">
                {signal.volatilitySummary.momentumState}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-800/80 text-xs font-mono tabular-nums">
            <div className="flex items-center justify-between">
              <span className="text-slate-400 font-sans">Support</span>
              <span className="text-emerald-400 font-semibold">
                {formatPrice(priceAction.nearestSupport)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400 font-sans">Resistance</span>
              <span className="text-rose-400 font-semibold">
                {formatPrice(priceAction.nearestResistance)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400 font-sans">Swing Low</span>
              <span className="text-slate-200">{formatPrice(priceAction.recentSwingLow)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400 font-sans">Swing High</span>
              <span className="text-slate-200">{formatPrice(priceAction.recentSwingHigh)}</span>
            </div>
          </div>
        </section>

        {/* Classic 1m Indicator Signal Card */}
        <section className={`lg:col-span-7 rounded-xl border ${decisionStyles.border} bg-[#0C1322] p-4 flex flex-col justify-between gap-4`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className={`w-12 h-12 rounded-xl border ${decisionStyles.border} ${decisionStyles.bg} flex items-center justify-center`}>
                <DecisionIcon className={`w-6 h-6 ${decisionStyles.text}`} />
              </div>
              <div>
                <div className="text-xs text-slate-400">
                  Classic 1m Indicator Check · {signal.alignedCount}/{signal.totalRules} rules aligned
                </div>
                <div className="flex items-baseline gap-3">
                  <span className={`text-2xl sm:text-3xl font-bold tracking-tight ${decisionStyles.text}`}>
                    {decisionStyles.label}
                  </span>
                  <span className="text-xs font-medium text-slate-300">
                    {signal.setupQuality}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onOpenTurboSetup}
                className="min-h-[40px] px-3 py-2 rounded-lg border border-slate-700 hover:bg-slate-800 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                Barrier Check
              </button>
              <button
                type="button"
                onClick={onLogTradeFromSignal}
                className="min-h-[40px] px-3 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                Log Trade
              </button>
            </div>
          </div>

          {/* Primary Reasons */}
          <div className="space-y-1.5 text-xs sm:text-sm">
            {signal.reasons.map((reason, idx) => (
              <p key={idx} className="text-slate-200 leading-relaxed">
                {reason}
              </p>
            ))}
          </div>

          {/* Supporting vs Conflicting Factors */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-slate-800/80 text-xs">
            <div className="space-y-1">
              <div className="font-semibold text-emerald-400">Supporting Indicators</div>
              {signal.supportingIndicators.length > 0 ? (
                <ul className="space-y-1 text-slate-300">
                  {signal.supportingIndicators.slice(0, 3).map((item, i) => (
                    <li key={i} className="leading-snug">
                      · {item}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-slate-500">None currently aligned.</p>
              )}
            </div>

            <div className="space-y-1">
              <div className="font-semibold text-amber-400">Conflicting / Risk Factors</div>
              {signal.conflictingIndicators.length > 0 ? (
                <ul className="space-y-1 text-slate-300">
                  {signal.conflictingIndicators.slice(0, 3).map((item, i) => (
                    <li key={i} className="leading-snug">
                      · {item}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-slate-400">No immediate indicator conflicts.</p>
              )}
            </div>
          </div>

          <div className="text-[11px] text-slate-500 border-t border-slate-800/60 pt-2">
            Rule-alignment rating reflects deterministic indicator and structure agreement only — not a statistical probability of winning.
          </div>
        </section>
      </div>

      {/* Candlestick Chart with ICT Markers & Zones */}
      <CandlestickChart
        candles1m={candles1m}
        candles5m={candles5m}
        candles15m={candles15m}
        interval={chartInterval}
        onIntervalChange={onChartIntervalChange}
        nearestSupport={priceAction.nearestSupport}
        nearestResistance={priceAction.nearestResistance}
        barrierPrice={signal.barrierEvaluation.relevantBarrierPrice}
        barrierDirection={turboConfig.direction}
        ict={ict}
        ictSignal={ictSignal}
      />

      {/* Technical Indicator Strip (EMA 9, 21, 50, RSI 14, MACD, ATR) */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="rounded-xl border border-slate-800 bg-[#0C1322] p-3">
          <div className="text-xs text-slate-400">EMA 9 (1m)</div>
          <div className="mt-1 font-mono tabular-nums text-base font-semibold text-sky-300">
            {formatPrice(indicators.ema9)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Slope: {indicators.ema9Slope}</div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0C1322] p-3">
          <div className="text-xs text-slate-400">EMA 21 (1m)</div>
          <div className="mt-1 font-mono tabular-nums text-base font-semibold text-amber-300">
            {formatPrice(indicators.ema21)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Slope: {indicators.ema21Slope}</div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0C1322] p-3">
          <div className="text-xs text-slate-400">EMA 50 (1m)</div>
          <div className="mt-1 font-mono tabular-nums text-base font-semibold text-violet-300">
            {formatPrice(indicators.ema50)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Slope: {indicators.ema50Slope}</div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0C1322] p-3">
          <div className="text-xs text-slate-400">RSI 14 (1m)</div>
          <div
            className={`mt-1 font-mono tabular-nums text-base font-semibold ${
              (indicators.rsi14 ?? 50) >= 70
                ? 'text-amber-400'
                : (indicators.rsi14 ?? 50) >= 52
                  ? 'text-emerald-400'
                  : (indicators.rsi14 ?? 50) <= 30
                    ? 'text-amber-400'
                    : (indicators.rsi14 ?? 50) <= 48
                      ? 'text-rose-400'
                      : 'text-slate-200'
            }`}
          >
            {indicators.rsi14 !== null ? indicators.rsi14.toFixed(1) : '—'}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">{indicators.rsiZone}</div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0C1322] p-3">
          <div className="text-xs text-slate-400">MACD (12,26,9)</div>
          <div
            className={`mt-1 font-mono tabular-nums text-base font-semibold ${
              indicators.macdBias === 'BULLISH'
                ? 'text-emerald-400'
                : indicators.macdBias === 'BEARISH'
                  ? 'text-rose-400'
                  : 'text-slate-200'
            }`}
          >
            {indicators.macdHistogram !== null
              ? `${indicators.macdHistogram >= 0 ? '+' : ''}${indicators.macdHistogram.toFixed(3)}`
              : '—'}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            Line {indicators.macdLine !== null ? indicators.macdLine.toFixed(2) : '—'} ·{' '}
            {indicators.macdBias}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0C1322] p-3">
          <div className="text-xs text-slate-400">ATR 14 (1m)</div>
          <div className="mt-1 font-mono tabular-nums text-base font-semibold text-slate-100">
            {formatPrice(indicators.atr14)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            Regime: {indicators.volatilityRegime}
          </div>
        </div>
      </section>
    </div>
  );
}
