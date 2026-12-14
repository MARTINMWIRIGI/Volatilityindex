import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  LineSeries,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type SeriesMarker,
  type UTCTimestamp,
} from 'lightweight-charts';
import { calculateEMA } from '../engine/indicators';
import type { IctAnalysisSnapshot, IctSignalEvaluation } from '../types/ict';
import type { ChartInterval, OhlcCandle } from '../types/trading';
import { formatPrice } from '../utils/format';

interface CandlestickChartProps {
  candles1m: OhlcCandle[];
  candles5m: OhlcCandle[];
  candles15m: OhlcCandle[];
  interval: ChartInterval;
  onIntervalChange: (interval: ChartInterval) => void;
  nearestSupport: number | null;
  nearestResistance: number | null;
  barrierPrice: number | null;
  barrierDirection: 'UP' | 'DOWN';
  ict?: IctAnalysisSnapshot;
  ictSignal?: IctSignalEvaluation;
  heightClass?: string;
}

export function CandlestickChart({
  candles1m,
  candles5m,
  candles15m,
  interval,
  onIntervalChange,
  nearestSupport,
  nearestResistance,
  barrierPrice,
  barrierDirection,
  ict,
  ictSignal,
  heightClass = 'h-[340px] sm:h-[420px]',
}: CandlestickChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const markersPluginRef = useRef<ISeriesMarkersPluginApi<UTCTimestamp> | null>(null);
  const ema9SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const ema21SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const ema50SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);
  const prevIntervalRef = useRef<ChartInterval>(interval);
  const initializedRef = useRef(false);

  const [showEma9, setShowEma9] = useState(true);
  const [showEma21, setShowEma21] = useState(true);
  const [showEma50, setShowEma50] = useState(true);
  const [showLevels, setShowLevels] = useState(true);
  const [showIctMarkers, setShowIctMarkers] = useState(true);
  const [showIctZones, setShowIctZones] = useState(true);
  const [hoveredCandle, setHoveredCandle] = useState<OhlcCandle | null>(null);

  const activeCandles = useMemo(() => {
    if (interval === '5m') return candles5m;
    if (interval === '15m') return candles15m;
    return candles1m;
  }, [interval, candles1m, candles5m, candles15m]);

  const emaOverlays = useMemo(() => {
    const closes = activeCandles.map((c) => c.close);
    return {
      ema9: calculateEMA(closes, 9),
      ema21: calculateEMA(closes, 21),
      ema50: calculateEMA(closes, 50),
    };
  }, [activeCandles]);

  // Create chart instance once
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: '#09101D' },
        textColor: '#94A3B8',
        fontFamily: '"JetBrains Mono", monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: '#142033' },
        horzLines: { color: '#142033' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: '#38BDF8',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: '#0F172A',
        },
        horzLine: {
          color: '#38BDF8',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: '#0F172A',
        },
      },
      rightPriceScale: {
        borderColor: '#1E293B',
        scaleMargins: { top: 0.14, bottom: 0.14 },
      },
      timeScale: {
        borderColor: '#1E293B',
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 6,
      },
      localization: {
        priceFormatter: (price: number) => price.toFixed(2),
      },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#10B981',
      downColor: '#F43F5E',
      borderVisible: false,
      wickUpColor: '#10B981',
      wickDownColor: '#F43F5E',
      priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
    });

    const markersPlugin = createSeriesMarkers<UTCTimestamp>(candleSeries as ISeriesApi<'Candlestick', UTCTimestamp>, []);

    const ema9Series = chart.addSeries(LineSeries, {
      color: '#38BDF8',
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    });

    const ema21Series = chart.addSeries(LineSeries, {
      color: '#F59E0B',
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    });

    const ema50Series = chart.addSeries(LineSeries, {
      color: '#A78BFA',
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    });

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    markersPluginRef.current = markersPlugin;
    ema9SeriesRef.current = ema9Series;
    ema21SeriesRef.current = ema21Series;
    ema50SeriesRef.current = ema50Series;

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || !param.seriesData) {
        setHoveredCandle(null);
        return;
      }
      const data = param.seriesData.get(candleSeries) as
        | { open: number; high: number; low: number; close: number; time: UTCTimestamp }
        | undefined;
      if (data && typeof data.open === 'number') {
        setHoveredCandle({
          epoch: Number(data.time),
          open: data.open,
          high: data.high,
          low: data.low,
          close: data.close,
        });
      } else {
        setHoveredCandle(null);
      }
    });

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          chart.applyOptions({ width, height });
        }
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      markersPluginRef.current = null;
      ema9SeriesRef.current = null;
      ema21SeriesRef.current = null;
      ema50SeriesRef.current = null;
      initializedRef.current = false;
    };
  }, []);

  // Update candle + EMA series
  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    const ema9Series = ema9SeriesRef.current;
    const ema21Series = ema21SeriesRef.current;
    const ema50Series = ema50SeriesRef.current;
    const chart = chartRef.current;
    if (!candleSeries || !ema9Series || !ema21Series || !ema50Series || !chart) return;
    if (activeCandles.length === 0) return;

    const candleData = activeCandles.map((c) => ({
      time: c.epoch as UTCTimestamp,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
    }));

    candleSeries.setData(candleData);

    const buildLine = (vals: (number | null)[]) =>
      activeCandles
        .map((c, idx) =>
          vals[idx] !== null
            ? { time: c.epoch as UTCTimestamp, value: vals[idx] as number }
            : null,
        )
        .filter((pt): pt is { time: UTCTimestamp; value: number } => pt !== null);

    ema9Series.setData(showEma9 ? buildLine(emaOverlays.ema9) : []);
    ema21Series.setData(showEma21 ? buildLine(emaOverlays.ema21) : []);
    ema50Series.setData(showEma50 ? buildLine(emaOverlays.ema50) : []);

    if (!initializedRef.current || prevIntervalRef.current !== interval) {
      const total = candleData.length;
      const visibleBars = interval === '1m' ? 75 : 65;
      chart.timeScale().setVisibleLogicalRange({
        from: Math.max(0, total - visibleBars),
        to: total + 4,
      });
      initializedRef.current = true;
      prevIntervalRef.current = interval;
    }
  }, [activeCandles, emaOverlays, showEma9, showEma21, showEma50, interval]);

  // Update ICT series markers (Swings, Sweeps, MSS/CHOCH, Displacement, FVG)
  useEffect(() => {
    const plugin = markersPluginRef.current;
    if (!plugin) return;

    if (!showIctMarkers || !ict || activeCandles.length === 0) {
      plugin.setMarkers([]);
      return;
    }

    const granSec = interval === '15m' ? 900 : interval === '5m' ? 300 : 60;
    const validEpochs = new Set(activeCandles.map((c) => c.epoch));

    const snapped: SeriesMarker<UTCTimestamp>[] = [];
    const dedup = new Set<string>();

    for (const m of ict.chartMarkers) {
      const bucket = Math.floor(m.epoch / granSec) * granSec;
      if (!validEpochs.has(bucket)) continue;
      const key = `${bucket}-${m.text}-${m.position}`;
      if (dedup.has(key)) continue;
      dedup.add(key);

      snapped.push({
        time: bucket as UTCTimestamp,
        position: m.position,
        shape: m.shape,
        color: m.color,
        text: m.text,
      });
    }

    snapped.sort((a, b) => Number(a.time) - Number(b.time));
    plugin.setMarkers(snapped);
  }, [ict, showIctMarkers, interval, activeCandles]);

  // Update horizontal price lines (S/R, Barrier, ICT BSL/SSL, EQH/EQL, Dealing Range, EQ 50%, FVG bounds, Invalidation)
  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    if (!candleSeries) return;

    for (const line of priceLinesRef.current) {
      try {
        candleSeries.removePriceLine(line);
      } catch {
        // Ignore stale price line
      }
    }
    priceLinesRef.current = [];

    if (showLevels) {
      if (nearestResistance !== null) {
        priceLinesRef.current.push(
          candleSeries.createPriceLine({
            price: nearestResistance,
            color: '#FB7185',
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: 'RES',
          }),
        );
      }

      if (nearestSupport !== null) {
        priceLinesRef.current.push(
          candleSeries.createPriceLine({
            price: nearestSupport,
            color: '#34D399',
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: 'SUP',
          }),
        );
      }

      if (barrierPrice !== null && barrierPrice > 0) {
        priceLinesRef.current.push(
          candleSeries.createPriceLine({
            price: barrierPrice,
            color: '#F59E0B',
            lineWidth: 2,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: true,
            title: barrierDirection === 'UP' ? 'L-BARRIER' : 'U-BARRIER',
          }),
        );
      }
    }

    if (showIctZones && ict) {
      if (ict.bslLevels[0] !== undefined) {
        priceLinesRef.current.push(
          candleSeries.createPriceLine({
            price: ict.bslLevels[0],
            color: '#F43F5E',
            lineWidth: 1,
            lineStyle: LineStyle.LargeDashed,
            axisLabelVisible: true,
            title: 'BSL',
          }),
        );
      }

      if (ict.sslLevels[0] !== undefined) {
        priceLinesRef.current.push(
          candleSeries.createPriceLine({
            price: ict.sslLevels[0],
            color: '#10B981',
            lineWidth: 1,
            lineStyle: LineStyle.LargeDashed,
            axisLabelVisible: true,
            title: 'SSL',
          }),
        );
      }

      const eqh = ict.equalLevels.find((e) => e.type === 'EQH' && !e.swept);
      if (eqh) {
        priceLinesRef.current.push(
          candleSeries.createPriceLine({
            price: eqh.price,
            color: '#FB923C',
            lineWidth: 1,
            lineStyle: LineStyle.SparseDotted,
            axisLabelVisible: true,
            title: 'EQH',
          }),
        );
      }

      const eql = ict.equalLevels.find((e) => e.type === 'EQL' && !e.swept);
      if (eql) {
        priceLinesRef.current.push(
          candleSeries.createPriceLine({
            price: eql.price,
            color: '#2DD4BF',
            lineWidth: 1,
            lineStyle: LineStyle.SparseDotted,
            axisLabelVisible: true,
            title: 'EQL',
          }),
        );
      }

      if (ict.dealingRange) {
        priceLinesRef.current.push(
          candleSeries.createPriceLine({
            price: ict.dealingRange.equilibrium,
            color: '#94A3B8',
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: true,
            title: 'EQ 50%',
          }),
        );
      }

      const fvgToShow =
        ictSignal?.activeFvg ??
        ict.activeBullishFvgs[ict.activeBullishFvgs.length - 1] ??
        ict.activeBearishFvgs[ict.activeBearishFvgs.length - 1];

      if (fvgToShow) {
        const fvgColor = fvgToShow.direction === 'BULLISH' ? '#2DD4BF' : '#FB923C';
        priceLinesRef.current.push(
          candleSeries.createPriceLine({
            price: fvgToShow.high,
            color: fvgColor,
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: fvgToShow.direction === 'BULLISH' ? 'FVG+' : 'FVG-',
          }),
        );
        priceLinesRef.current.push(
          candleSeries.createPriceLine({
            price: fvgToShow.low,
            color: fvgColor,
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: false,
            title: '',
          }),
        );
      }

      if (ictSignal?.invalidationLevel !== null && ictSignal?.invalidationLevel !== undefined) {
        priceLinesRef.current.push(
          candleSeries.createPriceLine({
            price: ictSignal.invalidationLevel,
            color: '#E879F9',
            lineWidth: 1,
            lineStyle: LineStyle.SparseDotted,
            axisLabelVisible: true,
            title: 'ICT INV',
          }),
        );
      }
    }
  }, [
    nearestSupport,
    nearestResistance,
    barrierPrice,
    barrierDirection,
    showLevels,
    showIctZones,
    ict,
    ictSignal,
  ]);

  const displayBar = hoveredCandle ?? activeCandles[activeCandles.length - 1] ?? null;

  return (
    <div className="rounded-xl border border-slate-800 bg-[#09101D] overflow-hidden">
      {/* Chart toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 border-b border-slate-800/90 bg-[#0C1322]">
        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#060B14] border border-slate-800">
          {(['1m', '5m', '15m'] as ChartInterval[]).map((iv) => (
            <button
              key={iv}
              type="button"
              onClick={() => onIntervalChange(iv)}
              className={`min-h-[36px] px-3 text-xs font-mono font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                interval === iv
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              {iv}
            </button>
          ))}
        </div>

        {/* Overlay toggles */}
        <div className="flex items-center gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => setShowEma9((v) => !v)}
            className={`min-h-[36px] px-2.5 text-xs font-mono rounded-md border transition-colors whitespace-nowrap shrink-0 ${
              showEma9
                ? 'border-sky-500/40 bg-sky-500/10 text-sky-300'
                : 'border-slate-800 text-slate-500 hover:text-slate-300'
            }`}
          >
            EMA9
          </button>
          <button
            type="button"
            onClick={() => setShowEma21((v) => !v)}
            className={`min-h-[36px] px-2.5 text-xs font-mono rounded-md border transition-colors whitespace-nowrap shrink-0 ${
              showEma21
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                : 'border-slate-800 text-slate-500 hover:text-slate-300'
            }`}
          >
            EMA21
          </button>
          <button
            type="button"
            onClick={() => setShowEma50((v) => !v)}
            className={`min-h-[36px] px-2.5 text-xs font-mono rounded-md border transition-colors whitespace-nowrap shrink-0 ${
              showEma50
                ? 'border-violet-500/40 bg-violet-500/10 text-violet-300'
                : 'border-slate-800 text-slate-500 hover:text-slate-300'
            }`}
          >
            EMA50
          </button>
          <button
            type="button"
            onClick={() => setShowLevels((v) => !v)}
            className={`min-h-[36px] px-2.5 text-xs font-mono rounded-md border transition-colors whitespace-nowrap shrink-0 ${
              showLevels
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                : 'border-slate-800 text-slate-500 hover:text-slate-300'
            }`}
          >
            S/R & Barrier
          </button>
          {ict && (
            <>
              <button
                type="button"
                onClick={() => setShowIctMarkers((v) => !v)}
                className={`min-h-[36px] px-2.5 text-xs font-mono rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  showIctMarkers
                    ? 'border-teal-500/40 bg-teal-500/10 text-teal-300'
                    : 'border-slate-800 text-slate-500 hover:text-slate-300'
                }`}
              >
                ICT Markers
              </button>
              <button
                type="button"
                onClick={() => setShowIctZones((v) => !v)}
                className={`min-h-[36px] px-2.5 text-xs font-mono rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  showIctZones
                    ? 'border-fuchsia-500/40 bg-fuchsia-500/10 text-fuchsia-300'
                    : 'border-slate-800 text-slate-500 hover:text-slate-300'
                }`}
              >
                ICT Zones
              </button>
            </>
          )}
        </div>
      </div>

      {/* Live OHLC readout strip */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-1.5 bg-[#09101D] border-b border-slate-800/60 text-xs font-mono tabular-nums">
        {displayBar ? (
          <div className="flex flex-wrap items-center gap-3 text-slate-300">
            <span>
              <span className="text-slate-500 mr-1">O</span>
              {formatPrice(displayBar.open)}
            </span>
            <span>
              <span className="text-slate-500 mr-1">H</span>
              <span className="text-emerald-400">{formatPrice(displayBar.high)}</span>
            </span>
            <span>
              <span className="text-slate-500 mr-1">L</span>
              <span className="text-rose-400">{formatPrice(displayBar.low)}</span>
            </span>
            <span>
              <span className="text-slate-500 mr-1">C</span>
              <span
                className={
                  displayBar.close >= displayBar.open ? 'text-emerald-400' : 'text-rose-400'
                }
              >
                {formatPrice(displayBar.close)}
              </span>
            </span>
          </div>
        ) : (
          <span className="text-slate-500">Loading candle history...</span>
        )}
        <span className="text-[11px] text-slate-500">
          Primary Signal Engine: 1m · HTF: 5m & 15m · Viewing: {interval}
        </span>
      </div>

      {/* Chart Canvas */}
      <div className={`relative w-full ${heightClass}`}>
        <div ref={containerRef} className="w-full h-full" />
        {activeCandles.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#09101D]/90 text-sm text-slate-400">
            Waiting for Deriv historical candles...
          </div>
        )}
      </div>
    </div>
  );
}
