import {
  Activity,
  BarChart3,
  Bell,
  BookOpen,
  CandlestickChart as CandleIcon,
  Compass,
  Crosshair,
  Droplets,
  Layers,
  Percent,
  Settings,
  ShieldCheck,
  Smartphone,
  TrendingUp,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { NavTab } from '../types/trading';

export const HAMBURGER_NAV_ITEMS: {
  id: NavTab;
  label: string;
  icon: typeof Activity;
}[] = [
  { id: 'dashboard', label: 'Dashboard', icon: Activity },
  { id: 'chart', label: 'Live Chart', icon: CandleIcon },
  { id: 'mtf', label: 'Multi-Timeframe Analysis', icon: Layers },
  { id: 'structure', label: 'ICT Market Structure', icon: Compass },
  { id: 'liquidity', label: 'Liquidity Analysis', icon: Droplets },
  { id: 'fvg', label: 'Fair Value Gaps', icon: BarChart3 },
  { id: 'ote', label: 'Fibonacci OTE', icon: Percent },
  { id: 'signals', label: 'Trade Setup & Signals', icon: Crosshair },
  { id: 'alerts', label: 'Alerts & Notifications', icon: Bell },
  { id: 'journal', label: 'Trade Journal', icon: BookOpen },
  { id: 'risk', label: 'Risk Management', icon: ShieldCheck },
  { id: 'analytics', label: 'Performance & Backtest', icon: TrendingUp },
  { id: 'pwa', label: 'PWA Installation', icon: Smartphone },
  { id: 'settings', label: 'Settings', icon: Settings },
];

interface HamburgerDrawerProps {
  open: boolean;
  onClose: () => void;
  activeTab: NavTab;
  onSelect: (tab: NavTab) => void;
  unreadAlertsCount: number;
}

export function HamburgerDrawer({
  open,
  onClose,
  activeTab,
  onSelect,
  unreadAlertsCount,
}: HamburgerDrawerProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/65 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Drawer Panel */}
      <aside
        aria-label="Terminal navigation menu"
        className="relative z-10 w-72 max-w-[85vw] h-full bg-[#080E1A] border-r border-slate-800 flex flex-col shadow-2xl"
      >
        <div className="h-14 px-4 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div>
            <div className="text-sm font-bold text-slate-100">V100(1s) ICT Terminal</div>
            <div className="text-[11px] font-mono text-slate-400">Multi-Timeframe PWA</div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-2.5 space-y-0.5">
          {HAMBURGER_NAV_ITEMS.map((item, idx) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelect(item.id);
                  onClose();
                }}
                className={`w-full min-h-[44px] px-3 py-2 rounded-lg flex items-center justify-between gap-2 text-xs sm:text-sm font-medium transition-colors ${
                  active
                    ? 'bg-sky-500/15 text-sky-300 border border-sky-500/35'
                    : 'text-slate-300 hover:text-slate-100 hover:bg-slate-800/60 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className="font-mono text-[11px] text-slate-500 w-4 shrink-0">
                    {idx + 1}.
                  </span>
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'alerts' && unreadAlertsCount > 0 && (
                  <span className="font-mono text-[11px] font-bold text-amber-400 shrink-0">
                    {unreadAlertsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800 space-y-2 shrink-0 bg-[#060B14]">
          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={() => void install()}
              className="w-full min-h-[44px] px-3 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold transition-colors"
            >
              Install App (PWA)
            </button>
          )}
          {!isInstalled && !isInstallable && isIOS && (
            <button
              type="button"
              onClick={() => {
                onSelect('pwa');
                onClose();
              }}
              className="w-full min-h-[44px] px-3 rounded-lg border border-sky-500/40 bg-sky-500/10 text-sky-300 text-xs font-medium transition-colors"
            >
              iOS Install Guide
            </button>
          )}
          <div className="text-[11px] text-slate-500 leading-snug">
            Public Deriv WebSocket market data only. No credentials or auto-trading.
          </div>
        </div>
      </aside>
    </div>
  );
}
