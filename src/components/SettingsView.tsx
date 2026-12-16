import { AlertTriangle, Shield } from 'lucide-react';
import type { IctConfig } from '../types/ict';
import { IctFilterControls } from './IctFilterControls';

interface SettingsViewProps {
  ictConfig: IctConfig;
  onIctConfigChange: (next: IctConfig) => void;
  activeFilterOverrides: string[];
  onOpenAlerts: () => void;
  onOpenRisk: () => void;
  onOpenPwa: () => void;
}

export function SettingsView({
  ictConfig,
  onIctConfigChange,
  activeFilterOverrides,
  onOpenAlerts,
  onOpenRisk,
  onOpenPwa,
}: SettingsViewProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold text-slate-100">
            Terminal Settings & ICT Rules
          </h1>
          <p className="text-xs text-slate-400">
            Configure ICT validation thresholds, minimum Risk:Reward, and quick shortcuts for Alerts, Risk, and PWA setup.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenAlerts}
            className="min-h-[38px] px-3 rounded-lg border border-slate-800 bg-[#0C1322] hover:bg-slate-800 text-xs text-slate-200"
          >
            Alerts Settings
          </button>
          <button
            type="button"
            onClick={onOpenRisk}
            className="min-h-[38px] px-3 rounded-lg border border-slate-800 bg-[#0C1322] hover:bg-slate-800 text-xs text-slate-200"
          >
            Risk & Barrier
          </button>
          <button
            type="button"
            onClick={onOpenPwa}
            className="min-h-[38px] px-3 rounded-lg border border-slate-800 bg-[#0C1322] hover:bg-slate-800 text-xs text-slate-200"
          >
            PWA Install
          </button>
        </div>
      </div>

      {/* MTF OTE, Risk:Reward & Spread Parameters */}
      <section className="rounded-xl border border-slate-800 bg-[#0C1322] p-4 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        <button
          type="button"
          onClick={() =>
            onIctConfigChange({
              ...ictConfig,
              requireOteZoneForMtf: !ictConfig.requireOteZoneForMtf,
            })
          }
          className={`min-h-[48px] px-3 py-2 rounded-lg border text-left flex items-center justify-between gap-2 ${
            ictConfig.requireOteZoneForMtf
              ? 'border-emerald-500/40 bg-emerald-500/10 text-slate-100'
              : 'border-slate-800 bg-[#09101D] text-slate-400'
          }`}
        >
          <div>
            <div className="font-semibold">Require Strict Fib OTE (62%–79%) on MTF Entries</div>
            <div className="text-[11px] text-slate-400">
              When ON, MTF signal stays WAIT until spot pulls inside 62%–79% OTE.
            </div>
          </div>
          <span
            className={`font-mono font-bold shrink-0 ${
              ictConfig.requireOteZoneForMtf ? 'text-emerald-400' : 'text-slate-500'
            }`}
          >
            {ictConfig.requireOteZoneForMtf ? 'ON' : 'OFF'}
          </span>
        </button>

        <div className="rounded-lg border border-slate-800 bg-[#09101D] p-3">
          <label htmlFor="min-rr" className="text-slate-400 block mb-1">
            Hard Minimum Risk:Reward Ratio (Default 1:2.0)
          </label>
          <input
            id="min-rr"
            type="number"
            step="0.1"
            min="1.0"
            max="6.0"
            value={ictConfig.minRiskRewardRatio}
            onChange={(e) =>
              onIctConfigChange({
                ...ictConfig,
                minRiskRewardRatio: Math.max(1.0, parseFloat(e.target.value) || 2.0),
              })
            }
            className="w-full min-h-[40px] px-3 rounded-lg bg-[#060B14] border border-slate-800 text-sm font-mono text-slate-100"
          />
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#09101D] p-3">
          <label htmlFor="assumed-spread" className="text-slate-400 block mb-1">
            Backtest Spread / Execution Cost (Points)
          </label>
          <input
            id="assumed-spread"
            type="number"
            step="0.05"
            min="0"
            max="2.0"
            value={ictConfig.assumedSpreadPoints ?? 0.15}
            onChange={(e) =>
              onIctConfigChange({
                ...ictConfig,
                assumedSpreadPoints: Math.max(0, parseFloat(e.target.value) || 0.15),
              })
            }
            className="w-full min-h-[40px] px-3 rounded-lg bg-[#060B14] border border-slate-800 text-sm font-mono text-slate-100"
          />
        </div>
      </section>

      {/* Preserved ICT Confirmation Mode & Threshold Filters */}
      <IctFilterControls
        config={ictConfig}
        onChange={onIctConfigChange}
        activeOverrides={activeFilterOverrides}
      />

      {/* Security & Synthetic Disclaimer */}
      <section className="rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-2 text-xs text-slate-300">
        <div className="flex items-center gap-2 font-semibold text-slate-100">
          <Shield className="w-4 h-4 text-emerald-400" />
          <span>Data Privacy & Read-Only Public Architecture</span>
        </div>
        <p>
          This application connects exclusively to Deriv&apos;s public WebSocket market-data endpoint (<code>wss://api.derivws.com/trading/v1/options/ws/public</code>). It never requests Deriv passwords, OAuth tokens, or API secrets and never auto-executes orders.
        </p>
        <div className="flex items-start gap-2 text-amber-200/90 pt-1">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <span>
            Volatility 100 (1s) is an algorithmic synthetic index. ICT concepts (liquidity sweeps, order blocks, FVGs, Fibonacci OTE) are implemented as deterministic price-action heuristics rather than institutional order-flow claims, and confluence scores are not win probabilities.
          </span>
        </div>
      </section>
    </div>
  );
}
