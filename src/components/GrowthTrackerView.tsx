import { AlertCircle } from 'lucide-react';
import type { PerformanceStats, RiskConfig } from '../types/trading';
import { formatCurrency } from '../utils/format';

interface GrowthTrackerViewProps {
  riskConfig: RiskConfig;
  stats: PerformanceStats;
  onLogTradeClick: () => void;
}

export function GrowthTrackerView({
  riskConfig,
  stats,
  onLogTradeClick,
}: GrowthTrackerViewProps) {
  const target = 500;
  const current = riskConfig.currentBalance;
  const initial = riskConfig.startingBalance;
  const remaining = Math.max(0, target - current);
  const progressPct =
    target > initial
      ? Math.max(0, Math.min(100, ((current - initial) / (target - initial)) * 100))
      : current >= target
        ? 100
        : 0;

  // Build SVG equity curve path
  const points = stats.equityCurve;
  const balances = points.map((p) => p.balance);
  const minVal = Math.min(...balances, initial);
  const maxVal = Math.max(...balances, initial + 1);
  const range = Math.max(1, maxVal - minVal);

  const svgWidth = 640;
  const svgHeight = 200;
  const padX = 20;
  const padY = 20;

  const coords = points.map((pt, idx) => {
    const x =
      points.length <= 1
        ? padX
        : padX + (idx / (points.length - 1)) * (svgWidth - padX * 2);
    const y =
      svgHeight - padY - ((pt.balance - minVal) / range) * (svgHeight - padY * 2);
    return { x, y, ...pt };
  });

  const polylinePoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold text-slate-100">
            $500 Capital Growth Tracker
          </h1>
          <p className="text-xs text-slate-400">
            Progress and drawdown metrics derived exclusively from your logged journal trades and configured balance.
          </p>
        </div>
        <button
          type="button"
          onClick={onLogTradeClick}
          className="min-h-[40px] px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          Log Trade
        </button>
      </div>

      {/* $500 Target Progress Banner */}
      <section className="rounded-xl border border-slate-800 bg-[#0C1322] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="text-xs text-slate-400">Current Balance</div>
            <div className="mt-1 font-mono tabular-nums text-3xl sm:text-4xl font-bold text-slate-100">
              {formatCurrency(current)}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 font-mono tabular-nums text-xs sm:text-sm">
            <div>
              <div className="font-sans text-xs text-slate-400">Initial Balance</div>
              <div className="font-semibold text-slate-200">{formatCurrency(initial)}</div>
            </div>
            <div>
              <div className="font-sans text-xs text-slate-400">Objective Target</div>
              <div className="font-semibold text-sky-400">{formatCurrency(target)}</div>
            </div>
            <div>
              <div className="font-sans text-xs text-slate-400">Amount Remaining</div>
              <div className="font-semibold text-amber-400">{formatCurrency(remaining)}</div>
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-mono tabular-nums">
            <span className="font-sans text-slate-400">Milestone Completion</span>
            <span className="font-semibold text-emerald-400">{progressPct.toFixed(1)}%</span>
          </div>
          <div className="h-3 w-full rounded-full bg-[#060B14] border border-slate-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-sky-500 to-emerald-400 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </section>

      {/* Core Performance KPIs */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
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
          <div className="text-xs text-slate-400">Win Rate</div>
          <div className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-100">
            {stats.totalTrades > 0 ? `${stats.winRate.toFixed(1)}%` : '—'}
          </div>
          <div className="text-[11px] font-mono text-slate-400 mt-0.5">
            {stats.wins}W / {stats.losses}L / {stats.breakevens}BE
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0C1322] p-3">
          <div className="text-xs text-slate-400">Average Win</div>
          <div className="mt-1 font-mono tabular-nums text-lg font-bold text-emerald-400">
            {stats.wins > 0 ? formatCurrency(stats.averageWin, true) : '—'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0C1322] p-3">
          <div className="text-xs text-slate-400">Average Loss</div>
          <div className="mt-1 font-mono tabular-nums text-lg font-bold text-rose-400">
            {stats.losses > 0 ? `-${formatCurrency(stats.averageLoss)}` : '—'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0C1322] p-3 col-span-2 sm:col-span-1">
          <div className="text-xs text-slate-400">Maximum Drawdown</div>
          <div className="mt-1 font-mono tabular-nums text-lg font-bold text-rose-400">
            {formatCurrency(stats.maxDrawdownDollar)}
          </div>
          <div className="text-[11px] font-mono text-slate-400 mt-0.5">
            {stats.maxDrawdownPercent.toFixed(1)}% peak-to-trough
          </div>
        </div>
      </section>

      {/* Real Equity Curve */}
      <section className="rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-100">Realized Equity Curve</h2>
          <span className="text-xs font-mono text-slate-400">
            {stats.totalTrades} logged {stats.totalTrades === 1 ? 'trade' : 'trades'}
          </span>
        </div>

        {stats.totalTrades === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-lg">
            Equity curve will plot automatically as you log trades in the Trade Journal.
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="w-full h-48 sm:h-56 bg-[#09101D] rounded-lg border border-slate-800"
              role="img"
              aria-label="Realized account equity curve"
            >
              <line
                x1={padX}
                y1={svgHeight - padY}
                x2={svgWidth - padX}
                y2={svgHeight - padY}
                stroke="#1E293B"
                strokeWidth="1"
              />
              <polyline
                fill="none"
                stroke="#38BDF8"
                strokeWidth="2.5"
                strokeLinejoin="round"
                strokeLinecap="round"
                points={polylinePoints}
              />
              {coords.map((c) => (
                <circle
                  key={c.index}
                  cx={c.x}
                  cy={c.y}
                  r="4"
                  fill={c.balance >= initial ? '#10B981' : '#F43F5E'}
                  stroke="#09101D"
                  strokeWidth="1.5"
                />
              ))}
            </svg>
          </div>
        )}

        <div className="flex items-start gap-2 text-[11px] text-slate-400 pt-1">
          <AlertCircle className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
          <span>
            Trading synthetic indices with knock-out Turbo contracts carries substantial risk of stake loss. Past logged outcomes or target milestones never guarantee future account growth.
          </span>
        </div>
      </section>
    </div>
  );
}
