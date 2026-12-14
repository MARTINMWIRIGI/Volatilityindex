import { CheckCircle2, Download, Share, Smartphone, Wifi, WifiOff } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PwaInstallViewProps {
  isOnline: boolean;
}

export function PwaInstallView({ isOnline }: PwaInstallViewProps) {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const hasSw = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg sm:text-xl font-semibold text-slate-100">
          PWA Installation & Offline Mode
        </h1>
        <p className="text-xs text-slate-400">
          Install V100(1s) ICT Terminal as a standalone app on Android, iOS, or Desktop with cached shell assets and automatic live reconnect.
        </p>
      </div>

      {/* Status Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div className="rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-1">
          <div className="text-slate-400">Display Mode</div>
          <div className="font-mono text-sm font-bold text-slate-100 flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-sky-400" />
            <span>{isInstalled ? 'Standalone PWA Active' : 'Browser Tab'}</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-1">
          <div className="text-slate-400">Service Worker Cache</div>
          <div className="font-mono text-sm font-bold text-emerald-400 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>{hasSw ? 'Supported & Registered' : 'Unavailable'}</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-1">
          <div className="text-slate-400">Connectivity</div>
          <div
            className={`font-mono text-sm font-bold flex items-center gap-2 ${
              isOnline ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            {isOnline ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
            <span>{isOnline ? 'Online (Auto-reconnect active)' : 'Offline (Cached shell)'}</span>
          </div>
        </div>
      </div>

      {/* Install Prompt / Platform Instructions */}
      <section className="rounded-xl border border-slate-800 bg-[#0C1322] p-5 space-y-4">
        {isInstalled ? (
          <div className="flex items-center gap-3 text-sm text-emerald-300">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            <span>
              V100(1s) ICT Terminal is running in installed standalone mode.
            </span>
          </div>
        ) : isInstallable ? (
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-slate-100">
              One-Tap Installation Ready
            </h2>
            <p className="text-xs text-slate-300">
              Your browser supports direct PWA installation for fast home-screen launch and full-screen standalone display.
            </p>
            <button
              type="button"
              onClick={() => void install()}
              className="min-h-[44px] px-5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-sm font-semibold inline-flex items-center gap-2"
            >
              <Download className="w-4 h-4" />
              <span>Install V100 ICT Terminal</span>
            </button>
          </div>
        ) : (
          <div className="space-y-4 text-xs text-slate-300">
            <h2 className="text-sm font-semibold text-slate-100">
              Platform Installation Steps
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div
                className={`rounded-lg p-3.5 border space-y-1.5 ${
                  isAndroid ? 'border-sky-500/40 bg-sky-500/10' : 'border-slate-800 bg-[#09101D]'
                }`}
              >
                <div className="font-semibold text-slate-100">Android (Chrome / Edge)</div>
                <p>1. Open the browser menu (three dots in the top-right corner).</p>
                <p>2. Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</p>
                <p>3. Confirm installation to launch in standalone dark terminal mode.</p>
              </div>

              <div
                className={`rounded-lg p-3.5 border space-y-1.5 ${
                  isIOS ? 'border-sky-500/40 bg-sky-500/10' : 'border-slate-800 bg-[#09101D]'
                }`}
              >
                <div className="font-semibold text-slate-100 flex items-center gap-1.5">
                  <Share className="w-3.5 h-3.5 text-sky-400" />
                  <span>iOS Safari (iPhone / iPad)</span>
                </div>
                <p>1. Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.</p>
                <p>2. Scroll down and tap <strong>Add to Home Screen</strong>.</p>
                <p>3. Tap <strong>Add</strong> to install with the 180px PNG app icon.</p>
              </div>
            </div>

            <div className="rounded-lg p-3.5 border border-slate-800 bg-[#09101D] space-y-1">
              <div className="font-semibold text-slate-100">Desktop (Chrome / Edge)</div>
              <p>
                Click the install icon in the right side of your address bar, or open browser settings and choose <strong>Install V100(1s) ICT Multi-Timeframe Terminal</strong>.
              </p>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
