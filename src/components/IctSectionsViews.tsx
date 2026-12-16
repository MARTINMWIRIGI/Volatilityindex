import { useState } from 'react';
import { Check, Lock, RotateCcw, X } from 'lucide-react';
import { ALL_CHART_INTERVALS } from '../engine/candleAggregator';
import type {
  FibonacciOteSetup,
  IctAnalysisSnapshot,
  IctSignalEvaluation,
  MtfIctSnapshot,
  MtfSignalEvaluation,
} from '../types/ict';
import type { ChartInterval, IndicatorSnapshot, PriceActionAnalysis, SignalEvaluation } from '../types/trading';
import { formatEpochTime, formatMsTimestamp, formatPrice } from '../utils/format';
import { IctSignalCard } from './IctSignalCard';

/* -------------------------------------------------------------------------- */
/* 4. ICT Market Structure (BOS, MSS, CHOCH, Order Blocks, Breakers, MBs)     */
/* -------------------------------------------------------------------------- */
export function IctStructureView({
  mtf,
  priceAction,
}: {
  mtf: MtfIctSnapshot;
  priceAction: PriceActionAnalysis;
}) {
  const [selectedTf, setSelectedTf] = useState<ChartInterval>('5m');
  const snap = mtf.byTimeframe[selectedTf];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold text-slate-100">
            ICT Market Structure & Order Blocks
          </h1>
          <p className="text-xs text-slate-400">
            Confirmed (non-repainting) Swings, BOS, MSS, CHOCH, Order Blocks, Breaker Blocks, and Mitigation Blocks.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0C1322] border border-slate-800 overflow-x-auto max-w-full">
          {ALL_CHART_INTERVALS.map((tf) => (
            <button
              key={tf}
              type="button"
              onClick={() => setSelectedTf(tf)}
              className={`min-h-[36px] px-2.5 text-xs font-mono uppercase rounded-md ${
                selectedTf === tf
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              {tf}
            </button>
          ))}
        </div>
      </div>

      {/* Dealing Range & Trend Summary */}
      <section className="rounded-xl border border-slate-800 bg-[#0C1322] p-4 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3">
          <div className="text-slate-400">{selectedTf.toUpperCase()} Structure & Bias</div>
          <div className="mt-1 font-mono font-bold text-slate-100">
            {snap.bias} · {snap.trendStructure}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Closed bars: {snap.closedCount} · 1m PA: {priceAction.structureTrend}
          </div>
        </div>
        <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3">
          <div className="text-slate-400">Dealing Range & Equilibrium (50%)</div>
          <div className="mt-1 font-mono text-slate-200">
            {snap.dealingRange
              ? `${formatPrice(snap.dealingRange.low)}–${formatPrice(snap.dealingRange.high)} (EQ ${formatPrice(snap.dealingRange.equilibrium)})`
              : 'Insufficient swings'}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Current Zone: {snap.dealingRange?.currentZone ?? 'UNAVAILABLE'}
          </div>
        </div>
        <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3">
          <div className="text-slate-400">Active Blocks & CISD ({selectedTf.toUpperCase()})</div>
          <div className="mt-1 font-mono text-slate-200">
            OB: {snap.orderBlocks.length} · Brk: {snap.breakerBlocks.length} · CISD:{' '}
            {snap.cisds.length} · FVG+OB: {snap.fvgObConfluences.length}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Confirmed closed-candle patterns only
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* BOS / MSS / CHOCH & Displacements */}
        <section className="rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-3">
          <h2 className="text-sm font-semibold text-slate-100">
            BOS, MSS, CHOCH & Displacements ({selectedTf.toUpperCase()})
          </h2>
          {snap.structureShifts.length === 0 && snap.displacements.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              No confirmed structure shifts or displacement candles in recent {selectedTf} bars.
            </p>
          ) : (
            <div className="space-y-2 text-xs">
              {snap.structureShifts
                .slice()
                .reverse()
                .slice(0, 6)
                .map((sh) => (
                  <div
                    key={sh.id}
                    className="rounded-lg bg-[#09101D] border border-slate-800 p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between font-mono">
                      <span
                        className={`font-bold ${
                          sh.direction === 'BULLISH' ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {sh.direction} {sh.kind} ({sh.confirmed ?? 'CONFIRMED'})
                      </span>
                      <span className="text-slate-400">{formatEpochTime(sh.epoch)}</span>
                    </div>
                    <p className="text-slate-300">{sh.explanation}</p>
                    {sh.invalidationCondition && (
                      <p className="text-[11px] text-slate-500">{sh.invalidationCondition}</p>
                    )}
                  </div>
                ))}
              {snap.displacements
                .slice()
                .reverse()
                .slice(0, 4)
                .map((dp) => (
                  <div
                    key={dp.id}
                    className="rounded-lg bg-[#09101D] border border-slate-800 p-2.5 flex items-center justify-between gap-2"
                  >
                    <span className="text-sky-300">{dp.explanation}</span>
                    <span className="font-mono text-slate-400 shrink-0">
                      {formatEpochTime(dp.epoch)}
                    </span>
                  </div>
                ))}
            </div>
          )}
        </section>

        {/* Order Blocks, Breaker Blocks & Mitigation Blocks */}
        <section className="rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-3">
          <h2 className="text-sm font-semibold text-slate-100">
            Order Blocks, Breakers & Mitigation Blocks
          </h2>
          {[...snap.orderBlocks, ...snap.breakerBlocks, ...snap.mitigationBlocks].length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              No active Order, Breaker, or Mitigation Blocks detected on {selectedTf.toUpperCase()}.
            </p>
          ) : (
            <div className="space-y-2 text-xs">
              {[...snap.orderBlocks, ...snap.breakerBlocks, ...snap.mitigationBlocks]
                .slice()
                .reverse()
                .slice(0, 8)
                .map((ob) => (
                  <div
                    key={ob.id}
                    className="rounded-lg bg-[#09101D] border border-slate-800 p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between font-mono">
                      <span
                        className={`font-bold ${
                          ob.direction === 'BULLISH' ? 'text-cyan-300' : 'text-fuchsia-300'
                        }`}
                      >
                        {ob.kind.replace('_', ' ')} · {ob.direction}
                      </span>
                      <span className="text-slate-300">
                        {formatPrice(ob.low)}–{formatPrice(ob.high)} ({ob.status})
                      </span>
                    </div>
                    <p className="text-slate-300">{ob.explanation}</p>
                    <p className="text-[11px] text-slate-500">
                      {ob.invalidationCondition} · {formatEpochTime(ob.createdEpoch)}
                    </p>
                  </div>
                ))}
            </div>
          )}
        </section>
      </div>

      {/* CISD (Change in State of Delivery) & FVG+OB Confluences */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-3">
          <h2 className="text-sm font-semibold text-slate-100">
            CISD — Change in State of Delivery ({selectedTf.toUpperCase()})
          </h2>
          {snap.cisds.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">
              No confirmed CISD delivery shifts on {selectedTf.toUpperCase()}.
            </p>
          ) : (
            <div className="space-y-2 text-xs">
              {snap.cisds
                .slice()
                .reverse()
                .slice(0, 5)
                .map((c) => (
                  <div
                    key={c.id}
                    className="rounded-lg bg-[#09101D] border border-slate-800 p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between font-mono">
                      <span
                        className={`font-bold ${
                          c.direction === 'BULLISH' ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {c.direction} CISD @ {formatPrice(c.deliveryOpenLevel)}
                      </span>
                      <span className="text-slate-400">{formatEpochTime(c.epoch)}</span>
                    </div>
                    <p className="text-slate-300">{c.explanation}</p>
                    <p className="text-[11px] text-slate-500">{c.invalidationCondition}</p>
                  </div>
                ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-3">
          <h2 className="text-sm font-semibold text-slate-100">
            FVG + Order Block Confluences ({selectedTf.toUpperCase()})
          </h2>
          {snap.fvgObConfluences.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">
              No active FVG + Order Block overlaps on {selectedTf.toUpperCase()}.
            </p>
          ) : (
            <div className="space-y-2 text-xs">
              {snap.fvgObConfluences.slice(0, 5).map((cf) => (
                <div
                  key={cf.id}
                  className="rounded-lg bg-[#09101D] border border-slate-800 p-3 space-y-1"
                >
                  <div className="flex items-center justify-between font-mono">
                    <span
                      className={`font-bold ${
                        cf.direction === 'BULLISH' ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {cf.direction} FVG+OB OVERLAP
                    </span>
                    <span className="text-sky-300">
                      {formatPrice(cf.low)}–{formatPrice(cf.high)}
                    </span>
                  </div>
                  <p className="text-slate-300">{cf.explanation}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. Liquidity Analysis (BSL, SSL, EQH, EQL, Sweeps, PDH/PDL, PWH/PWL)       */
/* -------------------------------------------------------------------------- */
export function LiquidityView({
  mtf,
  livePrice,
}: {
  mtf: MtfIctSnapshot;
  livePrice: number | null;
}) {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg sm:text-xl font-semibold text-slate-100">
          Liquidity Analysis & Sweep Ledger
        </h1>
        <p className="text-xs text-slate-400">
          Resting Buy-Side / Sell-Side liquidity pools, Equal Highs/Lows, Session/Daily/Weekly references, and confirmed sweeps.
        </p>
      </div>

      {/* Multi-timeframe Key Reference Pools */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
        <div className="rounded-xl border border-slate-800 bg-[#0C1322] p-3">
          <div className="font-sans text-rose-400 font-semibold">Prev Day High (PDH)</div>
          <div className="mt-1 text-base font-bold text-slate-100">
            {formatPrice(mtf.referenceLevels.pdh)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0C1322] p-3">
          <div className="font-sans text-emerald-400 font-semibold">Prev Day Low (PDL)</div>
          <div className="mt-1 text-base font-bold text-slate-100">
            {formatPrice(mtf.referenceLevels.pdl)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0C1322] p-3">
          <div className="font-sans text-rose-400 font-semibold">Prev Week High (PWH)</div>
          <div className="mt-1 text-base font-bold text-slate-100">
            {formatPrice(mtf.referenceLevels.pwh)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0C1322] p-3">
          <div className="font-sans text-emerald-400 font-semibold">Prev Week Low (PWL)</div>
          <div className="mt-1 text-base font-bold text-slate-100">
            {formatPrice(mtf.referenceLevels.pwl)}
          </div>
        </div>
      </div>

      {/* Per-TF Liquidity Pools */}
      <section className="rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-100">
            BSL / SSL Pools Across Timeframes
          </h2>
          <span className="font-mono text-xs text-slate-400">Spot {formatPrice(livePrice)}</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
          {(['1d', '4h', '1h', '15m', '5m', '1m'] as ChartInterval[]).map((tf) => {
            const snap = mtf.byTimeframe[tf];
            return (
              <div
                key={tf}
                className="rounded-lg bg-[#09101D] border border-slate-800 p-3 space-y-1.5"
              >
                <div className="font-semibold text-sky-300 uppercase">{tf} Pools</div>
                <div className="text-rose-400">
                  BSL: {snap.bslLevels.slice(0, 2).map((p) => formatPrice(p)).join(' · ') || '—'}
                </div>
                <div className="text-emerald-400">
                  SSL: {snap.sslLevels.slice(0, 2).map((p) => formatPrice(p)).join(' · ') || '—'}
                </div>
                {snap.equalLevels.slice(0, 2).map((eq, idx) => (
                  <div key={idx} className="font-sans text-[11px] text-amber-300">
                    {eq.explanation}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </section>

      {/* Confirmed Liquidity Sweeps */}
      <section className="rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-3">
        <h2 className="text-sm font-semibold text-slate-100">
          Confirmed Liquidity Sweeps (All Timeframes)
        </h2>
        {mtf.allSweeps.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">No confirmed liquidity sweeps detected.</p>
        ) : (
          <div className="space-y-2 text-xs">
            {mtf.allSweeps.slice(0, 12).map((sw) => (
              <div
                key={sw.id}
                className="rounded-lg bg-[#09101D] border border-slate-800 p-3 flex flex-wrap items-start justify-between gap-2"
              >
                <div className="space-y-0.5">
                  <div
                    className={`font-mono font-bold ${
                      sw.direction === 'BULLISH' ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {sw.sourceLabel} · {sw.confirmed ?? 'CONFIRMED'}
                  </div>
                  <p className="text-slate-300">{sw.explanation}</p>
                  {sw.invalidationCondition && (
                    <p className="text-[11px] text-slate-500">{sw.invalidationCondition}</p>
                  )}
                </div>
                <span className="font-mono text-slate-400">{formatEpochTime(sw.epoch)}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 6. Fair Value Gaps (FVG & Inverse FVG)                                     */
/* -------------------------------------------------------------------------- */
export function FvgView({ mtf }: { mtf: MtfIctSnapshot }) {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg sm:text-xl font-semibold text-slate-100">
          Fair Value Gaps (FVG) & Inverse FVGs (IFVG)
        </h1>
        <p className="text-xs text-slate-400">
          Unmitigated, partially mitigated, and inverted imbalances tracked across all timeframes with exact boundaries and invalidation levels.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-3">
          <h2 className="text-sm font-semibold text-slate-100">
            Active Fair Value Gaps ({mtf.allActiveFvgs.length})
          </h2>
          {mtf.allActiveFvgs.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">No active unmitigated FVGs right now.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {mtf.allActiveFvgs.slice(0, 14).map((f) => (
                <div
                  key={f.id}
                  className="rounded-lg bg-[#09101D] border border-slate-800 p-3 space-y-1"
                >
                  <div className="flex items-center justify-between font-mono tabular-nums">
                    <span
                      className={`font-bold ${
                        f.direction === 'BULLISH' ? 'text-teal-300' : 'text-orange-300'
                      }`}
                    >
                      {(f.timeframe ?? '1m').toUpperCase()} {f.direction} FVG
                    </span>
                    <span className="text-slate-200">
                      {formatPrice(f.low)}–{formatPrice(f.high)} ({f.status.replace('_', ' ')})
                    </span>
                  </div>
                  <p className="text-slate-300">{f.explanation}</p>
                  {f.invalidationCondition && (
                    <p className="text-[11px] text-slate-500">
                      {f.invalidationCondition} · {formatEpochTime(f.createdEpoch)}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-3">
          <h2 className="text-sm font-semibold text-slate-100">
            Inverse Fair Value Gaps (IFVG) ({mtf.allInverseFvgs.length})
          </h2>
          {mtf.allInverseFvgs.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              No active Inverse FVGs detected across timeframes.
            </p>
          ) : (
            <div className="space-y-2 text-xs">
              {mtf.allInverseFvgs.slice(0, 14).map((inv) => (
                <div
                  key={inv.id}
                  className="rounded-lg bg-[#09101D] border border-slate-800 p-3 space-y-1"
                >
                  <div className="flex items-center justify-between font-mono tabular-nums">
                    <span
                      className={`font-bold ${
                        inv.direction === 'BULLISH' ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {inv.timeframe.toUpperCase()} {inv.direction} IFVG
                    </span>
                    <span className="text-slate-200">
                      {formatPrice(inv.low)}–{formatPrice(inv.high)} ({inv.status})
                    </span>
                  </div>
                  <p className="text-slate-300">{inv.explanation}</p>
                  <p className="text-[11px] text-slate-500">
                    {inv.invalidationCondition} · Inverted {formatEpochTime(inv.invertedEpoch)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 7. Fibonacci OTE Engine View                                               */
/* -------------------------------------------------------------------------- */
export function FibonacciOteView({
  mtf,
  mtfSignal,
  frozenOteAnchor,
  onUnfreezeAnchor,
  livePrice,
}: {
  mtf: MtfIctSnapshot;
  mtfSignal: MtfSignalEvaluation;
  frozenOteAnchor: FibonacciOteSetup | null;
  onUnfreezeAnchor: () => void;
  livePrice: number | null;
}) {
  const activeOte = mtfSignal.activeFibOte ?? mtf.primaryFibOte;
  const allOtes = (['1h', '30m', '15m', '5m', '1m'] as ChartInterval[])
    .map((tf) => mtf.byTimeframe[tf].fibOte)
    .filter((x): x is FibonacciOteSetup => Boolean(x));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold text-slate-100">
            Fibonacci Optimal Trade Entry (OTE) Engine
          </h1>
          <p className="text-xs text-slate-400">
            Confirmed impulse legs with 0%, 50%, 62%, 70.5%, 79%, and 100% levels. Active signal swing anchors freeze until invalidated or expired.
          </p>
        </div>

        {frozenOteAnchor && (
          <button
            type="button"
            onClick={onUnfreezeAnchor}
            className="min-h-[40px] px-3 rounded-lg border border-sky-500/40 bg-sky-500/10 text-xs font-medium text-sky-300 flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Frozen Anchor</span>
          </button>
        )}
      </div>

      {activeOte ? (
        <section className="rounded-xl border border-sky-500/40 bg-[#0C1322] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs text-slate-400">
                Primary Fib OTE Anchor ({activeOte.timeframe.toUpperCase()})
              </div>
              <div className="text-base font-bold text-slate-100 flex items-center gap-2">
                <span
                  className={
                    activeOte.direction === 'BULLISH' ? 'text-emerald-400' : 'text-rose-400'
                  }
                >
                  {activeOte.direction} IMPULSE ({activeOte.impulseAtrMultiple.toFixed(1)}x ATR)
                </span>
                {activeOte.frozen && (
                  <span className="inline-flex items-center gap-1 text-xs font-mono text-sky-300">
                    <Lock className="w-3.5 h-3.5" /> FROZEN
                  </span>
                )}
              </div>
            </div>

            <div className="font-mono text-xs text-right tabular-nums">
              <div className="text-slate-300">Spot: {formatPrice(livePrice)}</div>
              <div className={activeOte.priceInOte ? 'text-emerald-400 font-bold' : 'text-amber-400'}>
                {activeOte.priceInOte
                  ? 'INSIDE OTE (62%–79%)'
                  : activeOte.priceInDiscountOrPremium
                    ? 'INSIDE 50% ZONE — NEAR OTE'
                    : 'WAITING FOR PULLBACK'}
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-300">{activeOte.explanation}</p>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs font-mono tabular-nums">
            {activeOte.levels.map((lvl) => {
              const isOte = lvl.label === '62%' || lvl.label === '70.5%' || lvl.label === '79%';
              return (
                <div
                  key={lvl.label}
                  className={`rounded-lg p-3 border ${
                    isOte
                      ? 'border-sky-500/40 bg-sky-500/10 text-sky-200'
                      : 'border-slate-800 bg-[#09101D] text-slate-200'
                  }`}
                >
                  <div className="text-slate-400">{lvl.label}</div>
                  <div className="mt-1 text-sm font-bold">{formatPrice(lvl.price)}</div>
                </div>
              );
            })}
          </div>
        </section>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-800 bg-[#0C1322] p-6 text-center text-xs text-slate-400">
          Waiting for a confirmed ATR-qualified impulse swing leg to construct Fibonacci OTE levels.
        </div>
      )}

      {/* Other Timeframes OTE Snapshots */}
      <section className="rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-3">
        <h2 className="text-sm font-semibold text-slate-100">Detected Impulse Legs by Timeframe</h2>
        {allOtes.length === 0 ? (
          <p className="text-xs text-slate-500">No active OTE legs detected across 1m–1h.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {allOtes.map((ote) => (
              <div
                key={ote.id}
                className="rounded-lg bg-[#09101D] border border-slate-800 p-3 space-y-1 font-mono"
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`font-bold ${
                      ote.direction === 'BULLISH' ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {ote.timeframe.toUpperCase()} {ote.direction}
                  </span>
                  <span className="text-sky-300">
                    OTE {formatPrice(ote.oteLow)}–{formatPrice(ote.oteHigh)}
                  </span>
                </div>
                <div className="font-sans text-slate-300">{ote.explanation}</div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 8. Trade Setup & Signals View (Exact Plan + Risk Gate + 100pt + Top-Down)  */
/* -------------------------------------------------------------------------- */
export function TradingSignalsView({
  ict,
  ictSignal,
  mtfSignal,
  classicSignal,
  indicators,
  onOpenSettings,
  onOpenRisk,
}: {
  ict: IctAnalysisSnapshot;
  ictSignal: IctSignalEvaluation;
  mtfSignal: MtfSignalEvaluation;
  classicSignal: SignalEvaluation;
  indicators: IndicatorSnapshot;
  onOpenSettings: () => void;
  onOpenRisk: () => void;
}) {
  const plan = mtfSignal.tradePlan;
  const risk = mtfSignal.riskValidation;
  const breakdown = mtfSignal.scoreBreakdown;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg sm:text-xl font-semibold text-slate-100">
          Trade Setup, Exact Parameters & Risk Validation
        </h1>
        <p className="text-xs text-slate-400">
          Top-down institutional trade setup with independent hard Risk Gate, 100-point Confluence breakdown, and 1m Turbo execution card.
        </p>
      </div>

      {/* Primary Decision + Exact Trade Plan Card */}
      <section className="rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <div className="text-xs text-slate-400">
              Primary Trade Decision · {mtfSignal.setupLabel} · {mtfSignal.marketPhase}
            </div>
            <div className="text-xl sm:text-2xl font-bold text-slate-100 flex flex-wrap items-center gap-3">
              <span
                className={
                  mtfSignal.primaryDecision === 'ENTER' && mtfSignal.direction === 'UP'
                    ? 'text-emerald-400'
                    : mtfSignal.primaryDecision === 'ENTER' && mtfSignal.direction === 'DOWN'
                      ? 'text-rose-400'
                      : mtfSignal.primaryDecision === 'NO TRADE'
                        ? 'text-slate-300'
                        : 'text-amber-400'
                }
              >
                {mtfSignal.actionLabel}
              </span>
              <span className="font-mono text-sm text-sky-400">
                Score {mtfSignal.confluenceScore}/100 ({mtfSignal.setupTier})
              </span>
              <span
                className={`font-mono text-xs font-semibold ${
                  risk.passed ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                Risk Gate: {risk.passed ? 'PASSED' : 'REJECTED'}
              </span>
            </div>
          </div>

          <div className="font-mono text-xs tabular-nums text-right text-slate-300">
            <div>{mtfSignal.timeframeAlignment}</div>
            <div className="text-slate-400">{mtfSignal.ltfExecutionStatus}</div>
          </div>
        </div>

        <p className="text-xs sm:text-sm text-slate-200">{mtfSignal.setupExplanation}</p>

        {/* Exact Trade Parameters Grid */}
        {plan ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs font-mono tabular-nums">
            <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3">
              <div className="font-sans text-slate-400">Entry Zone Min–Max</div>
              <div className="mt-1 font-bold text-sky-300">
                {formatPrice(plan.entryZoneMin)}–{formatPrice(plan.entryZoneMax)}
              </div>
              <div className="text-[11px] text-slate-400">{plan.entrySourceLabel}</div>
            </div>
            <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3">
              <div className="font-sans text-slate-400">Preferred Entry</div>
              <div className="mt-1 font-bold text-slate-100">{formatPrice(plan.preferredEntry)}</div>
              <div className="text-[11px] text-slate-400">Zone midpoint / OTE</div>
            </div>
            <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3">
              <div className="font-sans text-slate-400">Stop Loss & Invalidation</div>
              <div className="mt-1 font-bold text-fuchsia-300">{formatPrice(plan.stopLoss)}</div>
              <div className="text-[11px] text-slate-400">
                Inv {formatPrice(plan.structuralInvalidationLevel)} ({plan.riskPoints.toFixed(2)} pts)
              </div>
            </div>
            <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3">
              <div className="font-sans text-slate-400">Target 1 (T1)</div>
              <div className="mt-1 font-bold text-emerald-400">{formatPrice(plan.target1)}</div>
              <div className="text-[11px] text-slate-400">
                +{plan.rewardPoints1.toFixed(2)} pts · 1:{plan.rrTarget1}
              </div>
            </div>
            <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3">
              <div className="font-sans text-slate-400">Targets 2 & 3</div>
              <div className="mt-1 font-bold text-emerald-300">
                {formatPrice(plan.target2)} / {formatPrice(plan.target3)}
              </div>
              <div className="text-[11px] text-slate-400">
                {plan.rrTarget2 ? `1:${plan.rrTarget2}` : '—'}
                {plan.rrTarget3 ? ` / 1:${plan.rrTarget3}` : ''}
              </div>
            </div>
            <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3">
              <div className="font-sans text-slate-400">Zone Bound R:R</div>
              <div className="mt-1 font-bold text-slate-100">
                1:{plan.rrAtZoneMin} to 1:{plan.rrAtZoneMax}
              </div>
              <div className="text-[11px] text-slate-400">Min–Max zone ends</div>
            </div>
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-slate-800 bg-[#09101D] p-3 text-xs text-slate-400">
            No complete trade plan constructed yet: {mtfSignal.decisionReason}
          </div>
        )}

        {/* Independent Hard Risk Validation Gate + 100-Point Confluence Breakdown */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
          <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-100">
                Hard Risk Validation Gate (Independent of Score)
              </span>
              <span
                className={`font-mono font-bold ${
                  risk.passed ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {risk.passed ? 'ALL CHECKS PASSED' : `${risk.rejectionReasons.length} FAILED`}
              </span>
            </div>
            <div className="space-y-1.5 text-xs">
              {risk.checks.map((chk) => (
                <div key={chk.id} className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-slate-200 font-medium">{chk.label}</div>
                    <div className="text-[11px] text-slate-400 truncate">{chk.detail}</div>
                  </div>
                  <span
                    className={`font-mono text-[11px] font-bold shrink-0 inline-flex items-center gap-1 ${
                      chk.passed ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {chk.passed ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />}
                    {chk.passed ? 'PASS' : 'FAIL'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-100">
                100-Point Confluence Score Breakdown
              </span>
              <span className="font-mono font-bold text-sky-400">
                {breakdown.total}/100 · {breakdown.tierLabel}
              </span>
            </div>
            <div className="space-y-2 text-xs">
              {breakdown.categories.map((cat) => (
                <div key={cat.id} className="space-y-1">
                  <div className="flex items-center justify-between font-mono">
                    <span className="font-sans text-slate-200">{cat.label}</span>
                    <span className="text-sky-300">
                      {cat.points}/{cat.maxPoints}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-sky-400"
                      style={{ width: `${Math.min(100, (cat.points / Math.max(1, cat.maxPoints)) * 100)}%` }}
                    />
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">{cat.detail}</div>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-slate-500 pt-1">
              Note: Setup Quality Score measures technical alignment, not trade win probability.
            </p>
          </div>
        </div>

        {/* 12-Step Top-Down Narrative Sequence */}
        <div className="space-y-2 pt-2 border-t border-slate-800/80">
          <div className="text-xs font-semibold text-slate-200">
            12-Step Top-Down Institutional Sequence (1W → 1M)
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
            {mtfSignal.topDownSequence.map((st) => (
              <div
                key={st.stepNumber}
                className="rounded-lg bg-[#09101D] border border-slate-800 px-3 py-2 flex items-start justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-medium text-slate-200">
                    <span className="font-mono text-sky-400 mr-1.5">
                      {st.stepNumber}. {st.timeframe.toUpperCase()}
                    </span>
                    {st.label}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">{st.detail}</div>
                </div>
                <span
                  className={`font-mono text-[11px] font-semibold shrink-0 ${
                    st.met
                      ? st.provisional
                        ? 'text-amber-300'
                        : 'text-emerald-400'
                      : 'text-slate-500'
                  }`}
                >
                  {st.met ? (st.provisional ? 'PROV' : 'OK') : 'WAIT'}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="text-[11px] text-slate-400 space-y-0.5 pt-2 border-t border-slate-800/80">
          <div>
            <strong>Expiry:</strong> {plan?.signalExpiry ?? mtfSignal.expirationCondition}
          </div>
          {(plan?.invalidationConditions ?? mtfSignal.invalidationConditions).map((cond, i) => (
            <div key={i}>
              <strong>Invalidation {i + 1}:</strong> {cond}
            </div>
          ))}
          <div className="text-slate-500 pt-1">
            Generated {formatMsTimestamp(mtfSignal.generatedAtMs)} · Classic 1m Turbo Decision:{' '}
            <strong>{classicSignal.decision}</strong> · RSI14{' '}
            {indicators.rsi14 !== null ? indicators.rsi14.toFixed(1) : '—'}
          </div>
        </div>
      </section>

      {/* Preserved 1m Deriv Turbo ICT Signal Card */}
      <IctSignalCard
        ict={ict}
        ictSignal={ictSignal}
        onOpenAnalysis={onOpenSettings}
        onOpenTurboSetup={onOpenRisk}
      />
    </div>
  );
}
