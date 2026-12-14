import {
  Activity,
  BarChart3,
  BookOpen,
  CandlestickChart as CandleIcon,
  Crosshair,
  TrendingUp,
} from 'lucide-react';
import type { NavTab } from '../types/trading';

interface NavigationProps {
  activeTab: NavTab;
  onSelect: (tab: NavTab) => void;
}

export const NAV_ITEMS: { id: NavTab; label: string; shortLabel: string; icon: typeof Activity }[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: Activity },
  { id: 'chart', label: 'Live Chart', shortLabel: 'Chart', icon: CandleIcon },
  { id: 'analysis', label: 'Market Analysis', shortLabel: 'Analysis', icon: BarChart3 },
  { id: 'turbo', label: 'Turbo Setup', shortLabel: 'Turbo', icon: Crosshair },
  { id: 'journal', label: 'Trade Journal', shortLabel: 'Journal', icon: BookOpen },
  { id: 'growth', label: 'Growth Tracker', shortLabel: 'Growth', icon: TrendingUp },
];

export function MobileBottomNav({ activeTab, onSelect }: NavigationProps) {
  return (
    <nav
      aria-label="Primary mobile navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-[#060B14]/95 backdrop-blur-md border-t border-slate-800 grid grid-cols-6 items-center"
    >
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = activeTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect(item.id)}
            className={`h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-1 transition-colors ${
              active ? 'text-sky-400' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span className="text-[10px] font-medium whitespace-nowrap truncate max-w-full">
              {item.shortLabel}
            </span>
          </button>
        );
      })}
    </nav>
  );
}

export function DesktopSidebar({ activeTab, onSelect }: NavigationProps) {
  return (
    <aside className="hidden md:flex md:flex-col w-56 lg:w-60 shrink-0 border-r border-slate-800 bg-[#080E1A] p-3 gap-1">
      <div className="px-3 py-2 text-xs font-medium text-slate-400">
        Terminal Workspace
      </div>
      <nav aria-label="Primary desktop navigation" className="flex flex-col gap-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              className={`min-h-[44px] px-3 py-2.5 rounded-lg flex items-center gap-3 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 border border-transparent'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="mt-auto p-3 rounded-lg border border-slate-800 bg-[#0C1322] text-xs text-slate-400 space-y-1">
        <div className="font-semibold text-slate-200">Public Feed Mode</div>
        <p className="leading-relaxed">
          Reads live market prices via Deriv public WebSocket. No login or API key required.
        </p>
      </div>
    </aside>
  );
}
