import type { MtfIctSnapshot } from '../types/ict';
import type { ChartInterval } from '../types/trading';
import { formatPrice } from '../utils/format';

interface MtfAnalysisViewProps {
  mtf: MtfIctSnapshot;
  onSelectChartInterval: (interval: ChartInterval) => void;
}

export function MtfAnalysisView({ mtf, onSelectChartInterval }: MtfAnalysisViewProps) {
  const htf = mtf.htfAnalysis;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold text-slate-100">
            Detailed Top-Down ICT & MTF Narrative
          </h1>
          <p className="text-xs text-slate-400">
            Coordinated 7-timeframe responsibility from 1W macro bias down to 1M precision trigger.
          </p>
        </div>

        <div className="text-right text-xs font-mono">
          <div className="text-slate-400">Dominant HTF Bias · Phase</div>
          <div
            className={`text-sm font-bold ${
              mtf.htfBias === 'BULLISH'
                ? 'text-emerald-400'
                : mtf.htfBias === 'BEARISH'
                  ? 'text-rose-400'
                  : 'text-amber-400'
            }`}
          >
            {mtf.htfBias} · {htf.marketPhase} ({mtf.alignmentSummary})
          </div>
        </div>
      </div>

      {/* Dedicated HTF Bias Narrative & Draw on Liquidity */}
      <section className="rounded-xl border border-sky-500/35 bg-[#0C1322] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Higher-Timeframe Narrative (1W / 1D / 4H / 1H)</h2>
            <p className="text-xs text-slate-300 mt-0.5">{htf.narrativeExplanation}</p>
          </div>
          <div className="text-right font-mono text-xs">
            <div className="text-slate-400">Draw on Liquidity</div>
            <div className="font-bold text-sky-300">{htf.nearestDrawOnLiquidity.label}</div>
            <div className="text-[11px] text-slate-400">
              {htf.nearestDrawOnLiquidity.explanation}
            </div>
          </div>
        </div>

        {/* Individual 1W, 1D, 4H, 1H Breakdown Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 text-xs">
          {htf.timeframeBreakdowns.map((item) => (
            <button
              key={item.timeframe}
              type="button"
              onClick={() => onSelectChartInterval(item.timeframe)}
              className="rounded-lg bg-[#09101D] border border-slate-800 hover:border-sky-500/40 p-3 text-left space-y-1.5 transition-colors"
            >
              <div className="flex items-center justify-between font-mono">
                <span className="font-bold text-sky-300 uppercase">
                  {item.timeframe} · {item.role}
                </span>
                <span
                  className={`font-bold ${
                    item.bias === 'BULLISH'
                      ? 'text-emerald-400'
                      : item.bias === 'BEARISH'
                        ? 'text-rose-400'
                        : 'text-amber-400'
                  }`}
                >
                  {item.bias}
                </span>
              </div>
              <div className="text-slate-200 font-medium truncate">{item.structure}</div>
              <div className="text-[11px] text-slate-400 truncate">{item.latestBosMss}</div>
              <div className="font-mono text-[11px] text-slate-300 tabular-nums pt-1 border-t border-slate-800/70">
                Zone: {item.premiumDiscount} · BSL {formatPrice(item.externalLiquidity.bsl)} · SSL{' '}
                {formatPrice(item.externalLiquidity.ssl)}
              </div>
              <div className="font-mono text-[11px] text-slate-400">
                Phase: {item.phase} · FVG {item.importantFvgsCount} · OB {item.importantObsCount}
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Reference Highs / Lows (PWH/PWL, PDH/PDL, 4H/1H H/L) */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
        <div className="rounded-xl border border-slate-800 bg-[#0C1322] p-3">
          <div className="font-sans text-slate-400">Prev Week H / L (PWH/PWL)</div>
          <div className="mt-1 font-semibold text-slate-100">
            {formatPrice(mtf.referenceLevels.pwh)} / {formatPrice(mtf.referenceLevels.pwl)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0C1322] p-3">
          <div className="font-sans text-slate-400">Prev Day H / L (PDH/PDL)</div>
          <div className="mt-1 font-semibold text-slate-100">
            {formatPrice(mtf.referenceLevels.pdh)} / {formatPrice(mtf.referenceLevels.pdl)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0C1322] p-3">
          <div className="font-sans text-slate-400">Prev 4H / 1H Highs</div>
          <div className="mt-1 font-semibold text-rose-400">
            {formatPrice(mtf.referenceLevels.prev4hHigh)} / {formatPrice(mtf.referenceLevels.prev1hHigh)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0C1322] p-3">
          <div className="font-sans text-slate-400">Prev 4H / 1H Lows</div>
          <div className="mt-1 font-semibold text-emerald-400">
            {formatPrice(mtf.referenceLevels.prev4hLow)} / {formatPrice(mtf.referenceLevels.prev1hLow)}
          </div>
        </div>
      </section>

      {/* FVG + Order Block Confluence Zones */}
      {mtf.allConfluences.length > 0 && (
        <section className="rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-2.5">
          <h2 className="text-sm font-semibold text-slate-100">
            FVG + Order Block Confluence Zones ({mtf.allConfluences.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
            {mtf.allConfluences.slice(0, 6).map((c) => (
              <div key={c.id} className="rounded-lg bg-[#09101D] border border-slate-800 p-3 space-y-1">
                <div className="flex items-center justify-between font-mono">
                  <span
                    className={`font-bold uppercase ${
                      c.direction === 'BULLISH' ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {c.timeframe} {c.direction} FVG+OB
                  </span>
                  <span className="text-sky-300">
                    {formatPrice(c.low)}–{formatPrice(c.high)}
                  </span>
                </div>
                <p className="text-slate-300">{c.explanation}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Timeframe Matrix Table */}
      <section className="rounded-xl border border-slate-800 bg-[#0C1322] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-100">
            Coordinated 8-Timeframe Matrix (Click row to open chart)
          </h2>
          <span className="text-xs text-slate-400">Closed-candle structure</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-400 border-b border-slate-800 bg-[#09101D]">
                <th className="py-2.5 px-3 font-medium">Timeframe & Role</th>
                <th className="py-2.5 px-3 font-medium">Bias</th>
                <th className="py-2.5 px-3 font-medium">Market Structure</th>
                <th className="py-2.5 px-3 font-medium">Zone</th>
                <th className="py-2.5 px-3 font-medium text-right">BSL / SSL</th>
                <th className="py-2.5 px-3 font-medium text-center">FVG / OB / CISD / Conf</th>
                <th className="py-2.5 px-3 font-medium">Role Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {mtf.matrix.map((row) => (
                <tr
                  key={row.timeframe}
                  onClick={() => onSelectChartInterval(row.timeframe)}
                  className="hover:bg-slate-800/35 cursor-pointer transition-colors"
                >
                  <td className="py-3 px-3 whitespace-nowrap">
                    <div className="font-mono font-semibold text-sky-300">
                      {row.label}{' '}
                      <span className="text-slate-500 font-normal">({row.closedCount})</span>
                    </div>
                    <div className="text-[11px] text-slate-400">{row.role}</div>
                  </td>
                  <td
                    className={`py-3 px-3 font-mono font-bold whitespace-nowrap ${
                      row.bias === 'BULLISH'
                        ? 'text-emerald-400'
                        : row.bias === 'BEARISH'
                          ? 'text-rose-400'
                          : 'text-amber-400'
                    }`}
                  >
                    {row.bias}
                  </td>
                  <td className="py-3 px-3 text-slate-200 max-w-[200px] truncate">
                    {row.trendStructure}
                  </td>
                  <td className="py-3 px-3 font-mono text-slate-300 whitespace-nowrap">
                    {row.dealingZone}
                  </td>
                  <td className="py-3 px-3 font-mono tabular-nums text-right whitespace-nowrap">
                    <span className="text-rose-400">{formatPrice(row.nearestBsl)}</span>
                    <span className="text-slate-600 mx-1">/</span>
                    <span className="text-emerald-400">{formatPrice(row.nearestSsl)}</span>
                  </td>
                  <td className="py-3 px-3 font-mono tabular-nums text-center text-slate-300 whitespace-nowrap">
                    {row.activeFvgCount} / {row.activeObCount} / {row.activeCisdCount} /{' '}
                    <span className="text-sky-300">{row.confluenceCount}</span>
                  </td>
                  <td className="py-3 px-3">
                    <div
                      className={`font-mono font-semibold ${
                        row.supportsPrimaryIdea === 'SUPPORTS'
                          ? 'text-emerald-400'
                          : row.supportsPrimaryIdea === 'CONFLICTS'
                            ? 'text-rose-400'
                            : 'text-slate-400'
                      }`}
                    >
                      {row.supportsPrimaryIdea}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate max-w-[220px]">
                      {row.supportConflictNote}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
