import { Check, Minus, X } from 'lucide-react';
import type { IndicatorSnapshot, PriceActionAnalysis, SignalEvaluation } from '../types/trading';
import { formatEpochTime, formatPrice } from '../utils/format';

interface MarketAnalysisViewProps {
  livePrice: number | null;
  indicators: IndicatorSnapshot;
  priceAction: PriceActionAnalysis;
  signal: SignalEvaluation;
}

export function MarketAnalysisView({
  livePrice,
  indicators,
  priceAction,
  signal,
}: MarketAnalysisViewProps) {
  const recentSwings = [...priceAction.swingHighs, ...priceAction.swingLows]
    .sort((a, b) => b.epoch - a.epoch)
    .slice(0, 10);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg sm:text-xl font-semibold text-slate-100">
          1-Minute Market Analysis & Price Action
        </h1>
        <p className="text-xs text-slate-400">
          Transparent rules-based evaluation of trend, momentum, volatility, and structural price action. Evidence supports disciplined decisions rather than guaranteed predictions.
        </p>
      </div>

      {/* Rules-Based UP vs DOWN Checklist */}
      <section className="rounded-xl border border-slate-800 bg-[#0C1322] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Turbo Signal Rule Matrix (1m Primary)
            </h2>
            <p className="text-xs text-slate-400">
              All 6 directional rules must align with healthy feed data to trigger UP or DOWN; otherwise WAIT.
            </p>
          </div>
          <span
            className={`text-xs font-mono font-bold px-2.5 py-1 rounded-md border ${
              signal.decision === 'UP'
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                : signal.decision === 'DOWN'
                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-400'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-400'
            }`}
          >
            DECISION: {signal.decision}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-400 border-b border-slate-800 bg-[#09101D]">
                <th className="py-2.5 px-4 font-medium">Condition</th>
                <th className="py-2.5 px-3 font-medium text-center">UP</th>
                <th className="py-2.5 px-3 font-medium text-center">DOWN</th>
                <th className="py-2.5 px-4 font-medium">Observed 1m Reading</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {signal.rulesChecklist.map((rule) => (
                <tr key={rule.id} className="hover:bg-slate-800/30">
                  <td className="py-3 px-4 font-medium text-slate-200 whitespace-nowrap">
                    {rule.label}
                  </td>
                  <td className="py-3 px-3 text-center">
                    {rule.upMet ? (
                      <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                        <Check className="w-3.5 h-3.5" /> Met
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-slate-500">
                        <X className="w-3.5 h-3.5" /> No
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-3 text-center">
                    {rule.downMet ? (
                      <span className="inline-flex items-center gap-1 text-rose-400 font-semibold">
                        <Check className="w-3.5 h-3.5" /> Met
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-slate-500">
                        <Minus className="w-3.5 h-3.5" /> No
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-300">
                    {rule.detail}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Price Action Events + Support/Resistance & Swings */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <section className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">
              Advanced Price Action Signals
            </h2>
            <span className="text-xs text-slate-400">
              Structure: <strong className="text-slate-200">{priceAction.structureTrend}</strong>
            </span>
          </div>
          <p className="text-xs text-slate-400">{priceAction.structureSummary}</p>

          {priceAction.events.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-lg">
              No BOS, CHoCH, liquidity sweeps, false breakouts, engulfing, rejection, or exhaustion events detected in the last 8 closed 1m candles.
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {priceAction.events.map((ev, idx) => (
                <div key={`${ev.type}-${idx}`} className="py-2.5 flex items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 text-xs font-semibold">
                      <span
                        className={
                          ev.bias === 'BULLISH'
                            ? 'text-emerald-400'
                            : ev.bias === 'BEARISH'
                              ? 'text-rose-400'
                              : 'text-amber-400'
                        }
                      >
                        {ev.label}
                      </span>
                      <span className="text-slate-500">·</span>
                      <span className="font-mono text-slate-400">{ev.bias}</span>
                    </div>
                    <p className="text-xs text-slate-300">{ev.detail}</p>
                  </div>
                  <div className="text-right font-mono tabular-nums text-xs shrink-0">
                    <div className="text-slate-200">{formatPrice(ev.price)}</div>
                    <div className="text-slate-500">{formatEpochTime(ev.epoch)}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* S/R Clusters & Swing High/Low Sequence */}
        <section className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-4">
          <div className="space-y-2">
            <h2 className="text-sm font-semibold text-slate-100">
              Support & Resistance Zones
            </h2>
            <div className="grid grid-cols-2 gap-3 text-xs font-mono tabular-nums">
              <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3 space-y-1.5">
                <div className="font-sans text-rose-400 font-semibold">Resistance Levels</div>
                {priceAction.resistanceLevels.length > 0 ? (
                  priceAction.resistanceLevels.map((lvl, idx) => (
                    <div key={idx} className="flex justify-between text-slate-200">
                      <span>R{idx + 1}</span>
                      <span>{formatPrice(lvl)}</span>
                    </div>
                  ))
                ) : (
                  <div className="text-slate-500 font-sans">None overhead</div>
                )}
              </div>

              <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3 space-y-1.5">
                <div className="font-sans text-emerald-400 font-semibold">Support Levels</div>
                {priceAction.supportLevels.length > 0 ? (
                  priceAction.supportLevels.map((lvl, idx) => (
                    <div key={idx} className="flex justify-between text-slate-200">
                      <span>S{idx + 1}</span>
                      <span>{formatPrice(lvl)}</span>
                    </div>
                  ))
                ) : (
                  <div className="text-slate-500 font-sans">None below</div>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-800">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-100">Recent Swing Points</h3>
              <span className="text-xs font-mono text-slate-400">
                Spot {formatPrice(livePrice)}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs font-mono tabular-nums">
                <thead>
                  <tr className="text-left text-slate-400 border-b border-slate-800">
                    <th className="py-1.5 font-medium">Time</th>
                    <th className="py-1.5 font-medium">Type</th>
                    <th className="py-1.5 font-medium text-right">Price</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {recentSwings.map((sw, idx) => (
                    <tr key={`${sw.epoch}-${sw.type}-${idx}`}>
                      <td className="py-1.5 text-slate-400">{formatEpochTime(sw.epoch)}</td>
                      <td
                        className={`py-1.5 font-semibold ${
                          sw.type === 'HIGH' ? 'text-rose-400' : 'text-emerald-400'
                        }`}
                      >
                        {sw.label ?? sw.type}
                      </td>
                      <td className="py-1.5 text-right text-slate-200">
                        {formatPrice(sw.price)}
                      </td>
                    </tr>
                  ))}
                  {recentSwings.length === 0 && (
                    <tr>
                      <td colSpan={3} className="py-4 text-center text-slate-500 font-sans">
                        Collecting swing pivots...
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-800 text-xs font-mono tabular-nums grid grid-cols-2 gap-2 text-slate-300">
            <div>
              <span className="text-slate-400 font-sans block">MACD Signal</span>
              {indicators.macdSignal !== null ? indicators.macdSignal.toFixed(3) : '—'}
            </div>
            <div>
              <span className="text-slate-400 font-sans block">ATR Ratio (vs 50m)</span>
              {indicators.atrRatio !== null ? `${indicators.atrRatio.toFixed(2)}x` : '—'}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
