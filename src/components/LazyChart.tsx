import { Suspense, lazy } from 'react';
import type {
  IctAnalysisSnapshot,
  IctSignalEvaluation,
  MtfIctSnapshot,
  MtfSignalEvaluation,
} from '../types/ict';
import type { ChartInterval, OhlcCandle } from '../types/trading';

const LazyCandlestickChart = lazy(() =>
  import('./CandlestickChart').then((mod) => ({ default: mod.CandlestickChart })),
);

export interface LazyChartProps {
  candles1m: OhlcCandle[];
  candles5m: OhlcCandle[];
  candles15m: OhlcCandle[];
  candlesByInterval?: Record<ChartInterval, OhlcCandle[]>;
  interval: ChartInterval;
  onIntervalChange: (interval: ChartInterval) => void;
  nearestSupport: number | null;
  nearestResistance: number | null;
  barrierPrice: number | null;
  barrierDirection: 'UP' | 'DOWN';
  ict?: IctAnalysisSnapshot;
  ictSignal?: IctSignalEvaluation;
  mtf?: MtfIctSnapshot;
  mtfSignal?: MtfSignalEvaluation;
  heightClass?: string;
}

export function LazyChart(props: LazyChartProps) {
  return (
    <Suspense
      fallback={
        <div
          className={`rounded-xl border border-slate-800 bg-[#09101D] flex items-center justify-center text-xs text-slate-400 ${
            props.heightClass ?? 'h-[340px] sm:h-[420px]'
          }`}
        >
          Loading interactive chart engine...
        </div>
      }
    >
      <LazyCandlestickChart {...props} />
    </Suspense>
  );
}
