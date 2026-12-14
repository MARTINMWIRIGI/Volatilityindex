import type { MtfIctSnapshot } from '../types/ict';
import type { ChartInterval } from '../types/trading';
import { formatPrice } from '../utils/format';

interface MtfAnalysisViewProps {
  mtf: MtfIctSnapshot;
  onSelectChartInterval: (interval: ChartInterval) => void;
}

export function MtfAnalysisView({ mtf, onSelectChartInterval }: MtfAnalysisViewProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold text-slate-100">
            Multi-Timeframe Analysis Matrix
          </h1>
          <p className="text-xs text-slate-400">
            Top-down flow from Weekly, Daily, 4H, and 1H directional bias down to 30M, 15M, 5M, and 1M precision entries.
          </p>
        </div>

        <div className="text-right text-xs font-mono">
          <div className="text-slate-400">Primary HTF Bias</div>
          <div
            className={`text-sm font-bold ${
              mtf.htfBias === 'BULLISH'
                ? 'text-emerald-400'
                : mtf.htfBias === 'BEARISH'
                  ? 'text-rose-400'
                  : 'text-amber-400'
            }`}
          >
            {mtf.htfBias} · {mtf.alignmentSummary}
          </div>
        </div>
      </div>

      {/* Reference Highs / Lows (PWH/PWL, PDH/PDL, Session H/L) */}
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

      {/* Timeframe Matrix Table */}
      <section className="rounded-xl border border-slate-800 bg-[#0C1322] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-100">
            Top-Down Timeframe Matrix (Click row to open chart)
          </h2>
          <span className="text-xs text-slate-400">Closed-candle structure</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-400 border-b border-slate-800 bg-[#09101D]">
                <th className="py-2.5 px-3 font-medium">Timeframe</th>
                <th className="py-2.5 px-3 font-medium">Bias</th>
                <th className="py-2.5 px-3 font-medium">Market Structure</th>
                <th className="py-2.5 px-3 font-medium">Zone</th>
                <th className="py-2.5 px-3 font-medium text-right">BSL Target</th>
                <th className="py-2.5 px-3 font-medium text-right">SSL Target</th>
                <th className="py-2.5 px-3 font-medium text-center">FVGs / OBs</th>
                <th className="py-2.5 px-3 font-medium">Alignment</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {mtf.matrix.map((row) => (
                <tr
                  key={row.timeframe}
                  onClick={() => onSelectChartInterval(row.timeframe)}
                  className="hover:bg-slate-800/35 cursor-pointer transition-colors"
                >
                  <td className="py-3 px-3 font-mono font-semibold text-sky-300 whitespace-nowrap">
                    {row.label}{' '}
                    <span className="text-slate-500 font-normal">({row.closedCount})</span>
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
                  <td className="py-3 px-3 text-slate-200 max-w-[210px] truncate">
                    {row.trendStructure}
                  </td>
                  <td className="py-3 px-3 font-mono text-slate-300 whitespace-nowrap">
                    {row.dealingZone}
                  </td>
                  <td className="py-3 px-3 font-mono tabular-nums text-right text-rose-400">
                    {formatPrice(row.nearestBsl)}
                  </td>
                  <td className="py-3 px-3 font-mono tabular-nums text-right text-emerald-400">
                    {formatPrice(row.nearestSsl)}
                  </td>
                  <td className="py-3 px-3 font-mono tabular-nums text-center text-slate-300">
                    {row.activeFvgCount} / {row.activeObCount}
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
