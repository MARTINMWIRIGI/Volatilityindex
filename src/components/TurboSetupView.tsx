import { AlertTriangle, Info, Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import type {
  BarrierEvaluation,
  IndicatorSnapshot,
  InstrumentInfo,
  PerformanceStats,
  PriceActionAnalysis,
  RiskConfig,
  TurboConfig,
} from '../types/trading';
import { formatCurrency, formatPrice } from '../utils/format';

interface TurboSetupViewProps {
  instrument: InstrumentInfo | null;
  livePrice: number | null;
  turboConfig: TurboConfig;
  onTurboConfigChange: (next: TurboConfig) => void;
  barrierEval: BarrierEvaluation;
  indicators: IndicatorSnapshot;
  priceAction: PriceActionAnalysis;
  riskConfig: RiskConfig;
  onRiskConfigChange: (next: RiskConfig) => void;
  stats: PerformanceStats;
  isCooldownActive: boolean;
  cooldownRemainingText: string;
}

export function TurboSetupView({
  instrument,
  livePrice,
  turboConfig,
  onTurboConfigChange,
  barrierEval,
  indicators,
  priceAction,
  riskConfig,
  onRiskConfigChange,
  stats,
  isCooldownActive,
  cooldownRemainingText,
}: TurboSetupViewProps) {
  const breakEvenPoints =
    turboConfig.payoutPerPoint > 0 ? turboConfig.stake / turboConfig.payoutPerPoint : 0;

  const remainingDailyBudget = Math.max(0, riskConfig.dailyLossLimit + stats.todayPnl);
  const stakeExceedsBudget =
    turboConfig.stake > remainingDailyBudget ||
    (riskConfig.currentBalance > 0 && turboConfig.stake > riskConfig.currentBalance * 0.15);

  const postLossStakeIncreaseWarning =
    stats.lastOutcome === 'LOSS' && turboConfig.stake > riskConfig.stakeSize;

  const handleStakeSync = (newStake: number) => {
    const safe = Number.isFinite(newStake) && newStake >= 0 ? newStake : 0;
    onTurboConfigChange({ ...turboConfig, stake: safe });
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg sm:text-xl font-semibold text-slate-100">
          Turbo Contract Setup & Capital Protection
        </h1>
        <p className="text-xs text-slate-400">
          Configure contract terms, evaluate knock-out barrier clearance against live volatility, and enforce daily risk limits.
        </p>
      </div>

      {/* Mandatory Cooldown & Risk Alerts */}
      {isCooldownActive && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 flex items-start gap-3 text-xs sm:text-sm text-rose-200">
          <Lock className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-semibold">
              Mandatory Risk Cooldown Active ({cooldownRemainingText})
            </div>
            <p className="text-rose-200/85">
              {riskConfig.cooldownReason ||
                'Daily loss limit reached. Trading is locked for capital preservation until the next UTC session.'}
            </p>
          </div>
        </div>
      )}

      {stakeExceedsBudget && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 flex items-start gap-3 text-xs sm:text-sm text-amber-200">
          <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">Stake Exceeds Configured Risk Budget</div>
            <p className="text-amber-200/85">
              Proposed stake ({formatCurrency(turboConfig.stake)}) exceeds your remaining daily loss budget ({formatCurrency(remainingDailyBudget)}) or 15% of current balance.
            </p>
          </div>
        </div>
      )}

      {postLossStakeIncreaseWarning && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 flex items-start gap-3 text-xs sm:text-sm text-rose-200">
          <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">Anti-Martingale Guardrail</div>
            <p className="text-rose-200/85">
              Your last recorded trade was a LOSS. Never increase stake after a loss — reset stake back to your configured base ({formatCurrency(riskConfig.stakeSize)}).
            </p>
          </div>
        </div>
      )}

      {/* Main Grid: Turbo Parameters + Barrier Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Manual Turbo Configuration */}
        <section className="lg:col-span-6 rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">Turbo Contract Parameters</h2>
              <p className="text-xs text-slate-400">
                {instrument?.displayName ?? 'Volatility 100 (1s) Index'} · 1m Chart · Target {formatCurrency(riskConfig.targetBalance)}
              </p>
            </div>
            <span className="text-xs font-mono text-slate-300">
              Spot: {formatPrice(livePrice)}
            </span>
          </div>

          {/* Direction Selector */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300 block">
              Contract Direction
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onTurboConfigChange({ ...turboConfig, direction: 'UP' })}
                className={`min-h-[44px] rounded-lg border text-sm font-semibold transition-colors ${
                  turboConfig.direction === 'UP'
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-400'
                    : 'border-slate-800 bg-[#09101D] text-slate-400 hover:text-slate-200'
                }`}
              >
                TURBO UP
              </button>
              <button
                type="button"
                onClick={() => onTurboConfigChange({ ...turboConfig, direction: 'DOWN' })}
                className={`min-h-[44px] rounded-lg border text-sm font-semibold transition-colors ${
                  turboConfig.direction === 'DOWN'
                    ? 'border-rose-500 bg-rose-500/15 text-rose-400'
                    : 'border-slate-800 bg-[#09101D] text-slate-400 hover:text-slate-200'
                }`}
              >
                TURBO DOWN
              </button>
            </div>
          </div>

          {/* Numeric Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="turbo-stake" className="text-xs text-slate-400 block mb-1">
                Stake ($)
              </label>
              <input
                id="turbo-stake"
                type="number"
                step="0.05"
                min="0.01"
                value={turboConfig.stake}
                onChange={(e) => handleStakeSync(parseFloat(e.target.value))}
                className="w-full min-h-[44px] px-3 rounded-lg bg-[#09101D] border border-slate-800 focus:border-sky-500 focus:outline-none text-sm font-mono tabular-nums text-slate-100"
              />
            </div>

            <div>
              <label htmlFor="turbo-payout" className="text-xs text-slate-400 block mb-1">
                Payout per Point ($)
              </label>
              <input
                id="turbo-payout"
                type="number"
                step="0.01"
                min="0.01"
                value={turboConfig.payoutPerPoint}
                onChange={(e) =>
                  onTurboConfigChange({
                    ...turboConfig,
                    payoutPerPoint: Math.max(0.01, parseFloat(e.target.value) || 0.01),
                  })
                }
                className="w-full min-h-[44px] px-3 rounded-lg bg-[#09101D] border border-slate-800 focus:border-sky-500 focus:outline-none text-sm font-mono tabular-nums text-slate-100"
              />
            </div>

            <div>
              <label htmlFor="turbo-duration" className="text-xs text-slate-400 block mb-1">
                Contract Duration (minutes)
              </label>
              <input
                id="turbo-duration"
                type="number"
                step="1"
                min="1"
                max="120"
                value={turboConfig.durationMinutes}
                onChange={(e) =>
                  onTurboConfigChange({
                    ...turboConfig,
                    durationMinutes: Math.max(1, parseInt(e.target.value, 10) || 1),
                  })
                }
                className="w-full min-h-[44px] px-3 rounded-lg bg-[#09101D] border border-slate-800 focus:border-sky-500 focus:outline-none text-sm font-mono tabular-nums text-slate-100"
              />
            </div>

            <div>
              <label htmlFor="turbo-balance" className="text-xs text-slate-400 block mb-1">
                Current Account Balance ($)
              </label>
              <input
                id="turbo-balance"
                type="number"
                step="0.50"
                min="0"
                value={riskConfig.currentBalance}
                onChange={(e) =>
                  onRiskConfigChange({
                    ...riskConfig,
                    currentBalance: Math.max(0, parseFloat(e.target.value) || 0),
                  })
                }
                className="w-full min-h-[44px] px-3 rounded-lg bg-[#09101D] border border-slate-800 focus:border-sky-500 focus:outline-none text-sm font-mono tabular-nums text-slate-100"
              />
            </div>
          </div>

          {/* Barrier Input Mode */}
          <div className="space-y-2 pt-2 border-t border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-300">Barrier Configuration</span>
              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#09101D] border border-slate-800">
                <button
                  type="button"
                  onClick={() =>
                    onTurboConfigChange({ ...turboConfig, barrierInputMode: 'distance' })
                  }
                  className={`min-h-[34px] px-2.5 text-xs rounded-md transition-colors ${
                    turboConfig.barrierInputMode === 'distance'
                      ? 'bg-sky-500/20 text-sky-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Distance (pts)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onTurboConfigChange({
                      ...turboConfig,
                      barrierInputMode: 'price',
                      barrierPrice:
                        turboConfig.barrierPrice > 0
                          ? turboConfig.barrierPrice
                          : barrierEval.relevantBarrierPrice,
                    })
                  }
                  className={`min-h-[34px] px-2.5 text-xs rounded-md transition-colors ${
                    turboConfig.barrierInputMode === 'price'
                      ? 'bg-sky-500/20 text-sky-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Exact Level
                </button>
              </div>
            </div>

            {turboConfig.barrierInputMode === 'distance' ? (
              <div>
                <label htmlFor="barrier-dist" className="text-xs text-slate-400 block mb-1">
                  Barrier Distance from Spot (points)
                </label>
                <input
                  id="barrier-dist"
                  type="number"
                  step="0.5"
                  min="0.1"
                  value={turboConfig.barrierDistance}
                  onChange={(e) =>
                    onTurboConfigChange({
                      ...turboConfig,
                      barrierDistance: Math.max(0.1, parseFloat(e.target.value) || 0.1),
                    })
                  }
                  className="w-full min-h-[44px] px-3 rounded-lg bg-[#09101D] border border-slate-800 focus:border-sky-500 focus:outline-none text-sm font-mono tabular-nums text-slate-100"
                />
              </div>
            ) : (
              <div>
                <label htmlFor="barrier-price" className="text-xs text-slate-400 block mb-1">
                  Exact Knock-Out Barrier Price
                </label>
                <input
                  id="barrier-price"
                  type="number"
                  step="0.01"
                  value={turboConfig.barrierPrice}
                  onChange={(e) =>
                    onTurboConfigChange({
                      ...turboConfig,
                      barrierPrice: parseFloat(e.target.value) || 0,
                    })
                  }
                  className="w-full min-h-[44px] px-3 rounded-lg bg-[#09101D] border border-slate-800 focus:border-sky-500 focus:outline-none text-sm font-mono tabular-nums text-slate-100"
                />
              </div>
            )}
          </div>
        </section>

        {/* Barrier Clearance & Payoff Math */}
        <section className="lg:col-span-6 rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h2 className="text-sm font-semibold text-slate-100">
              Barrier Clearance & Volatility Check
            </h2>
            <span
              className={`text-xs font-mono font-semibold px-2.5 py-1 rounded-md border ${
                barrierEval.clearanceStatus === 'STRONG'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                  : barrierEval.clearanceStatus === 'MARGINAL'
                    ? 'border-amber-500/40 bg-amber-500/10 text-amber-400'
                    : 'border-rose-500/40 bg-rose-500/10 text-rose-400'
              }`}
            >
              {barrierEval.clearanceStatus}
            </span>
          </div>

          {/* Distinction Explainer */}
          <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3 text-xs space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-sky-300">
              <Info className="w-3.5 h-3.5 shrink-0" />
              <span>Turbo Knock-Out Mechanics ({turboConfig.direction})</span>
            </div>
            <p className="text-slate-300 leading-relaxed">
              <strong className="text-emerald-400">TURBO UP:</strong> Price must NOT touch or cross below its <strong>lower barrier</strong> during the contract window.
            </p>
            <p className="text-slate-300 leading-relaxed">
              <strong className="text-rose-400">TURBO DOWN:</strong> Price must NOT touch or cross above its <strong>upper barrier</strong> during the contract window.
            </p>
          </div>

          {/* Calculated Barrier Metrics */}
          <div className="grid grid-cols-2 gap-3 text-xs font-mono tabular-nums">
            <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3">
              <div className="font-sans text-slate-400">{barrierEval.barrierTypeLabel}</div>
              <div className="mt-1 text-base font-bold text-amber-400">
                {formatPrice(barrierEval.relevantBarrierPrice)}
              </div>
            </div>

            <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3">
              <div className="font-sans text-slate-400">Distance to Barrier</div>
              <div className="mt-1 text-base font-bold text-slate-100">
                {barrierEval.distancePoints.toFixed(2)} pts ({barrierEval.distancePercent.toFixed(2)}%)
              </div>
            </div>

            <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3">
              <div className="font-sans text-slate-400">
                Recent Adverse Excursion ({turboConfig.durationMinutes}m)
              </div>
              <div className="mt-1 text-base font-semibold text-rose-400">
                {barrierEval.recentAdverseExcursion !== null
                  ? `${barrierEval.recentAdverseExcursion.toFixed(2)} pts`
                  : '—'}
              </div>
              <div className="font-sans text-[11px] text-slate-500 mt-0.5">
                1m Max: {formatPrice(
                  turboConfig.direction === 'UP'
                    ? priceAction.adverseExcursion.up1mMax
                    : priceAction.adverseExcursion.down1mMax,
                )} pts
              </div>
            </div>

            <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3">
              <div className="font-sans text-slate-400">ATR Movement Estimate</div>
              <div className="mt-1 text-base font-semibold text-slate-100">
                {barrierEval.durationEnvelopePoints !== null
                  ? `${barrierEval.durationEnvelopePoints.toFixed(2)} pts`
                  : '—'}
              </div>
              <div className="font-sans text-[11px] text-slate-500 mt-0.5">
                1m ATR14: {formatPrice(indicators.atr14)} · Clear/ATR:{' '}
                {barrierEval.clearanceToAtrRatio !== null
                  ? `${barrierEval.clearanceToAtrRatio.toFixed(2)}x`
                  : '—'}
              </div>
            </div>
          </div>

          {/* User-Entered Contract Payoff Math */}
          <div className="rounded-lg bg-[#09101D] border border-slate-800 p-3 text-xs space-y-2">
            <div className="flex items-center justify-between font-medium text-slate-200">
              <span>Manual Contract Payoff Reference</span>
              <span className="font-mono text-sky-400">
                Break-even: +{breakEvenPoints.toFixed(2)} pts beyond barrier
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 font-mono tabular-nums text-center pt-1">
              <div className="p-2 rounded bg-[#0C1322] border border-slate-800">
                <div className="font-sans text-[11px] text-slate-400">At +10 pts</div>
                <div className="text-slate-100 font-semibold">
                  {formatCurrency(10 * turboConfig.payoutPerPoint - turboConfig.stake, true)}
                </div>
              </div>
              <div className="p-2 rounded bg-[#0C1322] border border-slate-800">
                <div className="font-sans text-[11px] text-slate-400">At +15 pts</div>
                <div className="text-emerald-400 font-semibold">
                  {formatCurrency(15 * turboConfig.payoutPerPoint - turboConfig.stake, true)}
                </div>
              </div>
              <div className="p-2 rounded bg-[#0C1322] border border-slate-800">
                <div className="font-sans text-[11px] text-slate-400">At +25 pts</div>
                <div className="text-emerald-400 font-semibold">
                  {formatCurrency(25 * turboConfig.payoutPerPoint - turboConfig.stake, true)}
                </div>
              </div>
            </div>
            <p className="text-[11px] text-slate-500">
              Figures reflect your manually entered stake and payout-per-point. This terminal does not query live Deriv contract pricing or execute orders.
            </p>
          </div>
        </section>
      </div>

      {/* Capital Protection & Risk Management Configuration */}
      <section className="rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              Capital Protection & Risk Rules
            </h2>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-300">
            Today: {stats.todayTrades}/{riskConfig.maxDailyTrades} trades · P&L{' '}
            <span className={stats.todayPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
              {formatCurrency(stats.todayPnl, true)}
            </span>{' '}
            · Consecutive Losses: {stats.consecutiveLosses}/{riskConfig.maxConsecutiveLosses}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label htmlFor="risk-start" className="text-xs text-slate-400 block mb-1">
              Starting Balance ($)
            </label>
            <input
              id="risk-start"
              type="number"
              step="1"
              min="1"
              value={riskConfig.startingBalance}
              onChange={(e) =>
                onRiskConfigChange({
                  ...riskConfig,
                  startingBalance: Math.max(0, parseFloat(e.target.value) || 0),
                })
              }
              className="w-full min-h-[44px] px-3 rounded-lg bg-[#09101D] border border-slate-800 focus:border-sky-500 focus:outline-none text-sm font-mono tabular-nums text-slate-100"
            />
          </div>

          <div>
            <label htmlFor="risk-daily-loss" className="text-xs text-slate-400 block mb-1">
              Daily Loss Limit ($)
            </label>
            <input
              id="risk-daily-loss"
              type="number"
              step="0.5"
              min="0.5"
              value={riskConfig.dailyLossLimit}
              onChange={(e) =>
                onRiskConfigChange({
                  ...riskConfig,
                  dailyLossLimit: Math.max(0.5, parseFloat(e.target.value) || 0.5),
                })
              }
              className="w-full min-h-[44px] px-3 rounded-lg bg-[#09101D] border border-slate-800 focus:border-sky-500 focus:outline-none text-sm font-mono tabular-nums text-slate-100"
            />
          </div>

          <div>
            <label htmlFor="risk-max-consec" className="text-xs text-slate-400 block mb-1">
              Max Consecutive Losses
            </label>
            <input
              id="risk-max-consec"
              type="number"
              step="1"
              min="1"
              max="20"
              value={riskConfig.maxConsecutiveLosses}
              onChange={(e) =>
                onRiskConfigChange({
                  ...riskConfig,
                  maxConsecutiveLosses: Math.max(1, parseInt(e.target.value, 10) || 1),
                })
              }
              className="w-full min-h-[44px] px-3 rounded-lg bg-[#09101D] border border-slate-800 focus:border-sky-500 focus:outline-none text-sm font-mono tabular-nums text-slate-100"
            />
          </div>

          <div>
            <label htmlFor="risk-max-trades" className="text-xs text-slate-400 block mb-1">
              Max Daily Trades
            </label>
            <input
              id="risk-max-trades"
              type="number"
              step="1"
              min="1"
              max="100"
              value={riskConfig.maxDailyTrades}
              onChange={(e) =>
                onRiskConfigChange({
                  ...riskConfig,
                  maxDailyTrades: Math.max(1, parseInt(e.target.value, 10) || 1),
                })
              }
              className="w-full min-h-[44px] px-3 rounded-lg bg-[#09101D] border border-slate-800 focus:border-sky-500 focus:outline-none text-sm font-mono tabular-nums text-slate-100"
            />
          </div>

          <div>
            <label htmlFor="risk-base-stake" className="text-xs text-slate-400 block mb-1">
              Base Stake Size ($)
            </label>
            <input
              id="risk-base-stake"
              type="number"
              step="0.05"
              min="0.01"
              value={riskConfig.stakeSize}
              onChange={(e) => {
                const val = Math.max(0.01, parseFloat(e.target.value) || 0.5);
                onRiskConfigChange({ ...riskConfig, stakeSize: val });
                onTurboConfigChange({ ...turboConfig, stake: val });
              }}
              className="w-full min-h-[44px] px-3 rounded-lg bg-[#09101D] border border-slate-800 focus:border-sky-500 focus:outline-none text-sm font-mono tabular-nums text-slate-100"
            />
          </div>
        </div>
      </section>
    </div>
  );
}
