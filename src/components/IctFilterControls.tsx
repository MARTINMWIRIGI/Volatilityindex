import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import { DEFAULT_ICT_CONFIG } from '../engine/ictEngine';
import type { IctConfig } from '../types/ict';

interface IctFilterControlsProps {
  config: IctConfig;
  onChange: (next: IctConfig) => void;
  activeOverrides: string[];
}

export function IctFilterControls({
  config,
  onChange,
  activeOverrides,
}: IctFilterControlsProps) {
  const toggleField = (field: keyof IctConfig) => {
    onChange({ ...config, [field]: !config[field] });
  };

  return (
    <section className="rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4 text-sky-400" />
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              ICT Confirmation Mode & Filter Controls
            </h2>
            <p className="text-xs text-slate-400">
              Safe strict defaults are pre-enabled. Any modified filter is surfaced transparently in the Signal Card.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onChange(DEFAULT_ICT_CONFIG)}
          className="min-h-[38px] px-3 rounded-lg border border-slate-700 hover:bg-slate-800 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset Safe Defaults</span>
        </button>
      </div>

      {activeOverrides.length > 0 && (
        <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">
          <span className="font-semibold">Modified Filters Active: </span>
          <span>{activeOverrides.join(' · ')}</span>
        </div>
      )}

      {/* Confirmation Mode */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-semibold text-slate-200">Confirmation Mode</div>
          <div className="text-[11px] text-slate-400">
            STRICT requires HTF directional tilt (5m/15m) + full enabled rules; STANDARD allows neutral HTF if non-contradictory.
          </div>
        </div>
        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#09101D] border border-slate-800">
          {(['STRICT', 'STANDARD'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => onChange({ ...config, confirmationMode: mode })}
              className={`min-h-[38px] px-3 text-xs font-mono font-semibold rounded-md transition-colors ${
                config.confirmationMode === mode
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>
      </div>

      {/* Individual Toggle Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
        {[
          { key: 'requireLiquiditySweep' as const, label: 'Liquidity Sweep (SSL/BSL)' },
          { key: 'requireDisplacement' as const, label: 'Displacement Candle' },
          { key: 'requireMssOrChoch' as const, label: 'Confirmed MSS / CHOCH' },
          { key: 'requireFvg' as const, label: 'Active Fair Value Gap' },
          { key: 'requireRetracementIntoEntry' as const, label: 'Retracement Into Zone' },
          { key: 'requireHtfAlignment' as const, label: '5m & 15m Non-Contradiction' },
          { key: 'requirePremiumDiscountFilter' as const, label: 'Premium/Discount Filter' },
          { key: 'useOteConfluence' as const, label: 'OTE Secondary Confluence' },
        ].map((item) => {
          const enabled = Boolean(config[item.key]);
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => toggleField(item.key)}
              className={`min-h-[44px] px-3 py-2 rounded-lg border text-left flex items-center justify-between gap-2 transition-colors ${
                enabled
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-slate-100'
                  : 'border-slate-800 bg-[#09101D] text-slate-400'
              }`}
            >
              <span className="truncate">{item.label}</span>
              <span
                className={`font-mono text-[11px] font-bold shrink-0 ${
                  enabled ? 'text-emerald-400' : 'text-slate-500'
                }`}
              >
                {enabled ? 'ON' : 'OFF'}
              </span>
            </button>
          );
        })}
      </div>

      {/* Numeric Threshold Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-800/80">
        <div>
          <label htmlFor="ict-eq-tol" className="text-xs text-slate-400 block mb-1">
            EQH/EQL Tolerance (ATR mult)
          </label>
          <input
            id="ict-eq-tol"
            type="number"
            step="0.05"
            min="0.05"
            max="1.0"
            value={config.equalLevelToleranceAtr}
            onChange={(e) =>
              onChange({
                ...config,
                equalLevelToleranceAtr: Math.max(0.05, parseFloat(e.target.value) || 0.25),
              })
            }
            className="w-full min-h-[44px] px-3 rounded-lg bg-[#09101D] border border-slate-800 focus:border-sky-500 focus:outline-none text-sm font-mono tabular-nums text-slate-100"
          />
        </div>

        <div>
          <label htmlFor="ict-sweep-min" className="text-xs text-slate-400 block mb-1">
            Sweep Min Exceed (ATR mult)
          </label>
          <input
            id="ict-sweep-min"
            type="number"
            step="0.02"
            min="0.02"
            max="1.0"
            value={config.sweepMinExceedAtr}
            onChange={(e) =>
              onChange({
                ...config,
                sweepMinExceedAtr: Math.max(0.02, parseFloat(e.target.value) || 0.08),
              })
            }
            className="w-full min-h-[44px] px-3 rounded-lg bg-[#09101D] border border-slate-800 focus:border-sky-500 focus:outline-none text-sm font-mono tabular-nums text-slate-100"
          />
        </div>

        <div>
          <label htmlFor="ict-disp-atr" className="text-xs text-slate-400 block mb-1">
            Displacement Body (ATR mult)
          </label>
          <input
            id="ict-disp-atr"
            type="number"
            step="0.05"
            min="0.8"
            max="3.0"
            value={config.displacementAtrMultiplier}
            onChange={(e) =>
              onChange({
                ...config,
                displacementAtrMultiplier: Math.max(0.8, parseFloat(e.target.value) || 1.35),
              })
            }
            className="w-full min-h-[44px] px-3 rounded-lg bg-[#09101D] border border-slate-800 focus:border-sky-500 focus:outline-none text-sm font-mono tabular-nums text-slate-100"
          />
        </div>

        <div>
          <label htmlFor="ict-bar-clear" className="text-xs text-slate-400 block mb-1">
            Min Barrier Clearance (ATR mult)
          </label>
          <input
            id="ict-bar-clear"
            type="number"
            step="0.05"
            min="0.5"
            max="4.0"
            value={config.minBarrierClearanceAtr}
            onChange={(e) =>
              onChange({
                ...config,
                minBarrierClearanceAtr: Math.max(0.5, parseFloat(e.target.value) || 1.25),
              })
            }
            className="w-full min-h-[44px] px-3 rounded-lg bg-[#09101D] border border-slate-800 focus:border-sky-500 focus:outline-none text-sm font-mono tabular-nums text-slate-100"
          />
        </div>
      </div>
    </section>
  );
}
