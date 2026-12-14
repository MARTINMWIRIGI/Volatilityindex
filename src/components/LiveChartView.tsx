import type {
  ChartInterval,
  OhlcCandle,
  PriceActionAnalysis,
  SignalEvaluation,
  TickData,
  TurboConfig,
} from '../types/trading';
import { formatEpochTime, formatPrice } from '../utils/format';
import { CandlestickChart } from './CandlestickChart';

interface LiveChartViewProps {
  candles1m: OhlcCandle[];
  candles5m: OhlcCandle[];
  candles15m: OhlcCandle[];
  chartInterval: ChartInterval;
  onChartIntervalChange: (interval: ChartInterval) => void;
  priceAction: PriceActionAnalysis;
  signal: SignalEvaluation;
  turboConfig: TurboConfig;
  recentTicks: TickData[];
}

export function LiveChartView({
  candles1m,
  candles5m,
  candles15m,
  chartInterval,
  onChartIntervalChange,
  priceAction,
  signal,
  turboConfig,
  recentTicks,
}: LiveChartViewProps) {
  const latestTick = recentTicks[0] ?? null;
  const secondsIntoCandle = latestTick ? latestTick.epoch % 60 : 0;
  const secondsRemaining = latestTick ? 60 - secondsIntoCandle : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold text-slate-100">
            Live Candlestick Terminal
          </h1>
          <p className="text-xs text-slate-400">
            300-bar historical buffer updated every second from live Deriv ticks.
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-slate-300">
          <span>
            1m Bar Close In:{' '}
            <strong className="text-sky-400">
              {secondsRemaining !== null ? `${secondsRemaining}s` : '—'}
            </strong>
          </span>
          <span>
            1m Bars Loaded: <strong>{candles1m.length}</strong>
          </span>
        </div>
      </div>

      <CandlestickChart
        candles1m={candles1m}
        candles5m={candles5m}
        candles15m={candles15m}
        interval={chartInterval}
        onIntervalChange={onChartIntervalChange}
        nearestSupport={priceAction.nearestSupport}
        nearestResistance={priceAction.nearestResistance}
        barrierPrice={signal.barrierEvaluation.relevantBarrierPrice}
        barrierDirection={turboConfig.direction}
        heightClass="h-[420px] sm:h-[520px]"
      />

      {/* Level Summary + Live Tick Tape */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-3">
          <h2 className="text-sm font-semibold text-slate-100">Active Chart Levels</h2>
          <div className="divide-y divide-slate-800/80 text-xs font-mono tabular-nums">
            <div className="py-2 flex items-center justify-between">
              <span className="text-slate-400 font-sans">Nearest Resistance</span>
              <span className="text-rose-400 font-semibold">
                {formatPrice(priceAction.nearestResistance)}
              </span>
            </div>
            <div className="py-2 flex items-center justify-between">
              <span className="text-slate-400 font-sans">Recent Swing High</span>
              <span className="text-slate-200">{formatPrice(priceAction.recentSwingHigh)}</span>
            </div>
            <div className="py-2 flex items-center justify-between">
              <span className="text-slate-400 font-sans">
                {signal.barrierEvaluation.barrierTypeLabel} ({turboConfig.direction})
              </span>
              <span className="text-amber-400 font-semibold">
                {formatPrice(signal.barrierEvaluation.relevantBarrierPrice)}
              </span>
            </div>
            <div className="py-2 flex items-center justify-between">
              <span className="text-slate-400 font-sans">Recent Swing Low</span>
              <span className="text-slate-200">{formatPrice(priceAction.recentSwingLow)}</span>
            </div>
            <div className="py-2 flex items-center justify-between">
              <span className="text-slate-400 font-sans">Nearest Support</span>
              <span className="text-emerald-400 font-semibold">
                {formatPrice(priceAction.nearestSupport)}
              </span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#0C1322] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">Live 1s Tick Tape</h2>
            <span className="text-xs text-slate-400">Latest real-time WebSocket quotes</span>
          </div>
          {recentTicks.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              Waiting for incoming live ticks...
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs font-mono tabular-nums">
                <thead>
                  <tr className="text-left text-slate-400 border-b border-slate-800">
                    <th className="py-2 pr-3 font-medium">Time</th>
                    <th className="py-2 pr-3 font-medium text-right">Quote</th>
                    <th className="py-2 pr-3 font-medium text-right">Bid</th>
                    <th className="py-2 pr-3 font-medium text-right">Ask</th>
                    <th className="py-2 font-medium text-right">Delta</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {recentTicks.slice(0, 8).map((tick, idx) => {
                    const prev = recentTicks[idx + 1];
                    const d = prev ? tick.quote - prev.quote : 0;
                    return (
                      <tr key={`${tick.epoch}-${idx}`}>
                        <td className="py-1.5 pr-3 text-slate-300">
                          {formatEpochTime(tick.epoch)}
                        </td>
                        <td className="py-1.5 pr-3 text-right font-semibold text-slate-100">
                          {formatPrice(tick.quote)}
                        </td>
                        <td className="py-1.5 pr-3 text-right text-slate-400">
                          {formatPrice(tick.bid)}
                        </td>
                        <td className="py-1.5 pr-3 text-right text-slate-400">
                          {formatPrice(tick.ask)}
                        </td>
                        <td
                          className={`py-1.5 text-right font-semibold ${
                            d > 0
                              ? 'text-emerald-400'
                              : d < 0
                                ? 'text-rose-400'
                                : 'text-slate-500'
                          }`}
                        >
                          {d > 0 ? `+${d.toFixed(2)}` : d < 0 ? d.toFixed(2) : '0.00'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
