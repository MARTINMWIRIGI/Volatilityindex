import { useState } from 'react';
import { Check, Minus, X } from 'lucide-react';
import type {
  IctAnalysisSnapshot,
  IctConfig,
  IctRecordedSignal,
  IctSignalEvaluation,
  PaperTradeOutcome,
} from '../types/ict';
import type {
  IndicatorSnapshot,
  OhlcCandle,
  PriceActionAnalysis,
  SignalEvaluation,
  TurboConfig,
} from '../types/trading';
import { formatEpochTime, formatPrice } from '../utils/format';
import { IctFilterControls } from './IctFilterControls';
import { IctHistoryBacktestPanel } from './IctHistoryBacktestPanel';

interface MarketAnalysisViewProps {
  livePrice: number | null;
  indicators: IndicatorSnapshot;
  priceAction: PriceActionAnalysis;
  signal: SignalEvaluation;
  ict: IctAnalysisSnapshot;
  ictSignal: IctSignalEvaluation;
  ictConfig: IctConfig;
  onIctConfigChange: (next: IctConfig) => void;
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
  turboConfig: TurboConfig;
}

type AnalysisSubTab = 'ict' | 'history' | 'classic';

export function MarketAnalysisView({
  livePrice,
  indicators,
  priceAction,
  signal,
  ict,
  ictSignal,
  ictConfig,
  onIctConfigChange,
  recordedSignals,
  onUpdatePaperOutcome,
  onClearIctHistory,
  candles1m,
  candles5m,
  candles15m,
  turboConfig,
}: MarketAnalysisViewProps) {
  const [subTab, setSubTab] = useState<AnalysisSubTab>('ict');

  const recentSwings = [...priceAction.swingHighs, ...priceAction.swingLows]
    .sort((a, b) => b.epoch - a.epoch)
    .slice(0, 10);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold text-slate-100">
            Market Analysis, ICT Engine & Testing
          </h1>
          <p className="text-xs text-slate-400">
            Multi-timeframe ICT price-action heuristics (15m/5m/1m), filter controls, live paper tracking, and zero-look-ahead backtesting.
          </p>
        </div>

        {/* Sub-view switcher */}
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0C1322] border border-slate-800 overflow-x-auto max-w-full">
          {(
            [
              { id: 'ict', label: 'ICT & Filters' },
              { id: 'history', label: `History & Backtest (${recordedSignals.length})` },
              { id: 'classic', label: '1m Indicators & PA' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`min-h-[36px] px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                subTab === tab.id
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {subTab === 'ict' && (
        <div className="space-y-4">
          {/* 1. Multi-Timeframe Alignment Context */}
          <section className="rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-100">
                Multi-Timeframe Directional Context
              </h2>
              <span
                className={`text-xs font-mono font-bold px-2.5 py-1 rounded-md border ${
                  ict.htfAlignment === 'ALIGNED_BULLISH'
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                    : ict.htfAlignment === 'ALIGNED_BEARISH'
                      ? 'border-rose-500/40 bg-rose-500/10 text-rose-400'
                      : 'border-amber-500/40 bg-amber-500/10 text-amber-400'
                }`}
              >
                {ict.htfAlignment.replace('_', ' ')}
              </span>
            </div>
            <p className="text-xs text-slate-300">{ict.htfAlignmentExplanation}</p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              {[ict.timeframe15m, ict.timeframe5m, ict.timeframe1m].map((tf) => (
                <div
                  key={tf.timeframe}
                  className="rounded-lg bg-[#09101D] border border-slate-800 p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between font-mono">
                    <span className="font-semibold text-slate-200">
                      {tf.timeframe} ({tf.closedCandleCount} closed)
                    </span>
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
                  <div className="text-slate-300">{tf.structureLabel}</div>
                  <div className="font-mono tabular-nums text-[11px] text-slate-400 flex justify-between pt-1 border-t border-slate-800/70">
                    <span>BSL {formatPrice(tf.nearestBsl)}</span>
                    <span>SSL {formatPrice(tf.nearestSsl)}</span>
                    <span>FVGs {tf.activeFvgCount}</span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 2. Confluence Score Breakdown + Dealing Range / Reference Levels */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <section className="lg:col-span-6 rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-100">
                  ICT Confluence Score Breakdown
                </h2>
                <span className="font-mono text-sm font-bold text-sky-400">
                  {ictSignal.confluenceScore} / 100
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Transparent heuristic alignment score (not a win probability). Failed mandatory conditions keep the final decision at WAIT / NO TRADE.
              </p>

              <div className="divide-y divide-slate-800/70 text-xs">
                {ictSignal.confluenceFactors.map((f) => (
                  <div key={f.id} className="py-2 flex items-start justify-between gap-3">
                    <div>
                      <div className="font-medium text-slate-200">{f.label}</div>
                      <div className="text-[11px] text-slate-400">{f.detail}</div>
                    </div>
                    <span className="font-mono tabular-nums font-semibold text-slate-100 shrink-0">
                      {f.points}/{f.maxPoints}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            <section className="lg:col-span-6 rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-3">
              <h2 className="text-sm font-semibold text-slate-100">
                Dealing Range, OTE & Reference Highs/Lows
              </h2>
              {ict.dealingRange ? (
                <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3 text-xs space-y-1.5 font-mono tabular-nums">
                  <div className="font-sans text-slate-300">{ict.dealingRange.explanation}</div>
                  <div className="grid grid-cols-2 gap-2 pt-1 text-slate-300">
                    <div>Range High: {formatPrice(ict.dealingRange.high)}</div>
                    <div>Range Low: {formatPrice(ict.dealingRange.low)}</div>
                    <div>50% Equilibrium: {formatPrice(ict.dealingRange.equilibrium)}</div>
                    <div>
                      OTE (61.8–78.6%): {formatPrice(ict.dealingRange.oteLow)}–
                      {formatPrice(ict.dealingRange.oteHigh)}
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500">Collecting dealing range swings...</p>
              )}

              <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums">
                <div className="rounded-lg bg-[#09101D] border border-slate-800 p-2.5">
                  <div className="font-sans text-slate-400">Prev 1m H / L</div>
                  <div className="text-slate-200 mt-0.5">
                    {formatPrice(ict.referenceLevels.prev1mHigh)} /{' '}
                    {formatPrice(ict.referenceLevels.prev1mLow)}
                  </div>
                </div>
                <div className="rounded-lg bg-[#09101D] border border-slate-800 p-2.5">
                  <div className="font-sans text-slate-400">Prev 5m H / L</div>
                  <div className="text-slate-200 mt-0.5">
                    {formatPrice(ict.referenceLevels.prev5mHigh)} /{' '}
                    {formatPrice(ict.referenceLevels.prev5mLow)}
                  </div>
                </div>
                <div className="rounded-lg bg-[#09101D] border border-slate-800 p-2.5">
                  <div className="font-sans text-slate-400">Prev 15m H / L</div>
                  <div className="text-slate-200 mt-0.5">
                    {formatPrice(ict.referenceLevels.prev15mHigh)} /{' '}
                    {formatPrice(ict.referenceLevels.prev15mLow)}
                  </div>
                </div>
                <div className="rounded-lg bg-[#09101D] border border-slate-800 p-2.5">
                  <div className="font-sans text-slate-400 truncate">
                    {ict.referenceLevels.utcSessionLabel}
                  </div>
                  <div className="text-slate-200 mt-0.5">
                    {formatPrice(ict.referenceLevels.utcSessionHigh)} /{' '}
                    {formatPrice(ict.referenceLevels.utcSessionLow)}
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* 3. Detected Liquidity, Sweeps, MSS, Displacements & FVGs */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-3">
              <h2 className="text-sm font-semibold text-slate-100">
                Liquidity Pools (BSL / SSL / EQH / EQL) & Sweeps
              </h2>
              <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums">
                <div className="rounded-lg bg-[#09101D] border border-slate-800 p-2.5">
                  <div className="font-sans text-rose-400 font-semibold">Buy-Side (BSL)</div>
                  <div className="mt-1 text-slate-200">
                    {ict.bslLevels.length > 0
                      ? ict.bslLevels.map((v) => formatPrice(v)).join(' · ')
                      : 'None detected'}
                  </div>
                </div>
                <div className="rounded-lg bg-[#09101D] border border-slate-800 p-2.5">
                  <div className="font-sans text-emerald-400 font-semibold">Sell-Side (SSL)</div>
                  <div className="mt-1 text-slate-200">
                    {ict.sslLevels.length > 0
                      ? ict.sslLevels.map((v) => formatPrice(v)).join(' · ')
                      : 'None detected'}
                  </div>
                </div>
              </div>

              {ict.equalLevels.length > 0 && (
                <div className="space-y-1 text-xs">
                  <div className="font-semibold text-slate-300">Equal Highs / Lows</div>
                  {ict.equalLevels.slice(0, 4).map((eq, i) => (
                    <div key={i} className="text-slate-400">
                      · {eq.explanation}
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-1.5 text-xs pt-2 border-t border-slate-800/80">
                <div className="font-semibold text-slate-300">Confirmed Liquidity Sweeps</div>
                {ict.sweeps.length === 0 ? (
                  <p className="text-slate-500">No confirmed liquidity sweeps in recent 30 closed 1m candles.</p>
                ) : (
                  ict.sweeps
                    .slice()
                    .reverse()
                    .slice(0, 4)
                    .map((sw) => (
                      <div key={sw.id} className="flex justify-between gap-2 text-slate-300">
                        <span>
                          <strong
                            className={
                              sw.direction === 'BULLISH' ? 'text-emerald-400' : 'text-rose-400'
                            }
                          >
                            {sw.sourceLabel}
                          </strong>
                          : {sw.explanation}
                        </span>
                        <span className="font-mono text-slate-400 shrink-0">
                          {formatEpochTime(sw.epoch)}
                        </span>
                      </div>
                    ))
                )}
              </div>
            </section>

            <section className="rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-3">
              <h2 className="text-sm font-semibold text-slate-100">
                MSS / CHOCH, Displacements & Fair Value Gaps (FVG)
              </h2>
              <div className="space-y-1.5 text-xs">
                <div className="font-semibold text-slate-300">Active & Recent FVGs</div>
                {ict.fvgs.length === 0 ? (
                  <p className="text-slate-500">No 3-candle FVGs detected in recent window.</p>
                ) : (
                  ict.fvgs
                    .slice()
                    .reverse()
                    .slice(0, 5)
                    .map((f) => (
                      <div
                        key={f.id}
                        className="flex items-center justify-between gap-2 rounded bg-[#09101D] border border-slate-800 px-2.5 py-1.5 font-mono tabular-nums"
                      >
                        <span
                          className={
                            f.direction === 'BULLISH' ? 'text-teal-300' : 'text-orange-300'
                          }
                        >
                          {f.direction} {formatPrice(f.low)}–{formatPrice(f.high)}
                        </span>
                        <span
                          className={
                            f.status === 'FILLED' ? 'text-slate-500' : 'text-emerald-400'
                          }
                        >
                          {f.status.replace('_', ' ')} ({f.mitigatedPercent.toFixed(0)}%)
                        </span>
                      </div>
                    ))
                )}
              </div>

              <div className="space-y-1 text-xs pt-2 border-t border-slate-800/80">
                <div className="font-semibold text-slate-300">
                  Recent MSS / CHOCH & Displacements
                </div>
                {ict.structureShifts.length === 0 && ict.displacements.length === 0 ? (
                  <p className="text-slate-500">No confirmed shifts or displacements in recent bars.</p>
                ) : (
                  <>
                    {ict.structureShifts
                      .slice()
                      .reverse()
                      .slice(0, 3)
                      .map((sh) => (
                        <div key={sh.id} className="text-slate-300">
                          · {sh.explanation} ({formatEpochTime(sh.epoch)})
                        </div>
                      ))}
                    {ict.displacements
                      .slice()
                      .reverse()
                      .slice(0, 3)
                      .map((dp) => (
                        <div key={dp.id} className="text-sky-300">
                          · {dp.explanation} ({formatEpochTime(dp.epoch)})
                        </div>
                      ))}
                  </>
                )}
              </div>
            </section>
          </div>

          {/* 4. User Filter Controls */}
          <IctFilterControls
            config={ictConfig}
            onChange={onIctConfigChange}
            activeOverrides={ictSignal.activeFilterOverrides}
          />
        </div>
      )}

      {subTab === 'history' && (
        <IctHistoryBacktestPanel
          recordedSignals={recordedSignals}
          onUpdatePaperOutcome={onUpdatePaperOutcome}
          onClearHistory={onClearIctHistory}
          candles1m={candles1m}
          candles5m={candles5m}
          candles15m={candles15m}
          ictConfig={ictConfig}
          turboConfig={turboConfig}
        />
      )}

      {subTab === 'classic' && (
        <div className="space-y-4">
          {/* Classic Rules-Based UP vs DOWN Checklist (Preserved) */}
          <section className="rounded-xl border border-slate-800 bg-[#0C1322] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">
                  Classic Turbo Signal Rule Matrix (1m Primary)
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

          {/* Price Action Events + Support/Resistance & Swings (Preserved) */}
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
      )}
    </div>
  );
}
