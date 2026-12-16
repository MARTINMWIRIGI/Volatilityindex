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
import { ALL_CHART_INTERVALS, INTERVAL_SECONDS } from '../engine/candleAggregator';
import { calculateEMA } from '../engine/indicators';
import type {
  IctAnalysisSnapshot,
  IctSignalEvaluation,
  MtfIctSnapshot,
  MtfSignalEvaluation,
} from '../types/ict';
import type { ChartInterval, OhlcCandle } from '../types/trading';
import { formatPrice } from '../utils/format';
import { ZoneBandsPrimitive, type ChartZoneBand } from './chartPrimitives';

interface CandlestickChartProps {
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

export function CandlestickChart({
  candles1m,
  candles5m,
  candles15m,
  candlesByInterval,
  interval,
  onIntervalChange,
  nearestSupport,
  nearestResistance,
  barrierPrice,
  barrierDirection,
  ict,
  ictSignal,
  mtf,
  mtfSignal,
  heightClass = 'h-[340px] sm:h-[420px]',
}: CandlestickChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const markersPluginRef = useRef<ISeriesMarkersPluginApi<UTCTimestamp> | null>(null);
  const bandsPrimitiveRef = useRef<ZoneBandsPrimitive | null>(null);
  const ema9SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const ema21SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const ema50SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);
  const prevIntervalRef = useRef<ChartInterval>(interval);
  const initializedRef = useRef(false);

  // Individual technical & ICT overlay toggles (all OFF by default until user turns them on)
  const [overlays, setOverlays] = useState(() => {
    const defaults = {
      ema9: false,
      ema21: false,
      ema50: false,
      levels: false,
      swings: false,
      shifts: false,
      sweeps: false,
      liquidity: false,
      fvgs: false,
      orderBlocks: false,
      premDisc: false,
      fibOte: false,
      tradeLines: false,
    };
    try {
      const raw = localStorage.getItem('v100_chart_overlays_v2');
      if (!raw) return defaults;
      return { ...defaults, ...JSON.parse(raw) };
    } catch {
      return defaults;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('v100_chart_overlays_v2', JSON.stringify(overlays));
    } catch {
      // Ignore storage quota errors
    }
  }, [overlays]);

  const showEma9 = overlays.ema9;
  const showEma21 = overlays.ema21;
  const showEma50 = overlays.ema50;
  const showLevels = overlays.levels;
  const showSwings = overlays.swings;
  const showShifts = overlays.shifts;
  const showSweeps = overlays.sweeps;
  const showLiquidity = overlays.liquidity;
  const showFvgs = overlays.fvgs;
  const showOrderBlocks = overlays.orderBlocks;
  const showPremDisc = overlays.premDisc;
  const showFibOte = overlays.fibOte;
  const showTradeLines = overlays.tradeLines;

  const toggleOverlay = (key: keyof typeof overlays) => {
    setOverlays((prev: typeof overlays) => ({ ...prev, [key]: !prev[key] }));
  };
  const clearAllOverlays = () => {
    setOverlays({
      ema9: false,
      ema21: false,
      ema50: false,
      levels: false,
      swings: false,
      shifts: false,
      sweeps: false,
      liquidity: false,
      fvgs: false,
      orderBlocks: false,
      premDisc: false,
      fibOte: false,
      tradeLines: false,
    });
  };

  const [hoveredCandle, setHoveredCandle] = useState<OhlcCandle | null>(null);

  const activeCandles = useMemo(() => {
    if (candlesByInterval && candlesByInterval[interval]) {
      return candlesByInterval[interval];
    }
    if (interval === '5m') return candles5m;
    if (interval === '15m') return candles15m;
    return candles1m;
  }, [interval, candlesByInterval, candles1m, candles5m, candles15m]);

  const activeTfPattern = mtf?.byTimeframe[interval] ?? null;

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

    const bandsPrimitive = new ZoneBandsPrimitive();
    candleSeries.attachPrimitive(bandsPrimitive);

    const markersPlugin = createSeriesMarkers<UTCTimestamp>(
      candleSeries as ISeriesApi<'Candlestick', UTCTimestamp>,
      [],
    );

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
    bandsPrimitiveRef.current = bandsPrimitive;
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
      bandsPrimitiveRef.current = null;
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
      const visibleBars = interval === '1m' ? 75 : interval === '1w' ? 52 : 65;
      chart.timeScale().setVisibleLogicalRange({
        from: Math.max(0, total - visibleBars),
        to: total + 4,
      });
      initializedRef.current = true;
      prevIntervalRef.current = interval;
    }
  }, [activeCandles, emaOverlays, showEma9, showEma21, showEma50, interval]);

  // Update ICT series markers filtered by user toggles for the selected timeframe
  useEffect(() => {
    const plugin = markersPluginRef.current;
    if (!plugin) return;

    const sourceMarkers = activeTfPattern?.chartMarkers ?? ict?.chartMarkers ?? [];
    if (sourceMarkers.length === 0 || activeCandles.length === 0) {
      plugin.setMarkers([]);
      return;
    }

    const validEpochs = new Set(activeCandles.map((c) => c.epoch));
    const granSec = INTERVAL_SECONDS[interval];

    const snapped: SeriesMarker<UTCTimestamp>[] = [];
    const dedup = new Set<string>();

    for (const m of sourceMarkers) {
      if (m.category === 'SWING' && !showSwings) continue;
      if ((m.category === 'MSS' || m.category === 'CISD') && !showShifts) continue;
      if (m.category === 'SWEEP' && !showSweeps) continue;
      if (m.category === 'OB' && !showOrderBlocks) continue;
      if (m.category === 'FVG' && !showFvgs) continue;

      const bucket = validEpochs.has(m.epoch)
        ? m.epoch
        : Math.floor(m.epoch / granSec) * granSec;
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
  }, [
    activeTfPattern,
    ict,
    interval,
    activeCandles,
    showSwings,
    showShifts,
    showSweeps,
    showOrderBlocks,
    showFvgs,
  ]);

  // Update shaded rectangle bands (FVGs, Order Blocks, Prem/Disc, Fib OTE 62-79%)
  useEffect(() => {
    const primitive = bandsPrimitiveRef.current;
    if (!primitive) return;

    const bands: ChartZoneBand[] = [];
    const dr = activeTfPattern?.dealingRange ?? ict?.dealingRange ?? null;

    if (showPremDisc && dr) {
      bands.push({
        id: 'band-premium',
        low: dr.equilibrium,
        high: dr.high,
        fillColor: 'rgba(244, 63, 94, 0.06)',
        borderColor: 'rgba(244, 63, 94, 0.25)',
        label: 'PREMIUM',
        labelColor: 'rgba(251, 113, 133, 0.7)',
      });
      bands.push({
        id: 'band-discount',
        low: dr.low,
        high: dr.equilibrium,
        fillColor: 'rgba(16, 185, 129, 0.06)',
        borderColor: 'rgba(16, 185, 129, 0.25)',
        label: 'DISCOUNT',
        labelColor: 'rgba(52, 211, 153, 0.7)',
      });
    }

    const fib = mtfSignal?.activeFibOte ?? activeTfPattern?.fibOte ?? null;
    if (showFibOte && fib) {
      bands.push({
        id: `band-ote-${fib.id}`,
        low: fib.oteLow,
        high: fib.oteHigh,
        fillColor: 'rgba(56, 189, 248, 0.14)',
        borderColor: 'rgba(56, 189, 248, 0.55)',
        label: `OTE 62-79% (${fib.timeframe})`,
        labelColor: 'rgba(125, 211, 252, 0.95)',
      });
    }

    if (showFvgs) {
      const fvgs = (activeTfPattern?.fvgs ?? ict?.fvgs ?? [])
        .filter((f) => f.status !== 'FILLED')
        .slice(-3);
      for (const f of fvgs) {
        bands.push({
          id: `band-${f.id}`,
          low: f.low,
          high: f.high,
          fillColor:
            f.direction === 'BULLISH'
              ? 'rgba(45, 212, 191, 0.14)'
              : 'rgba(251, 146, 60, 0.14)',
          borderColor:
            f.direction === 'BULLISH'
              ? 'rgba(45, 212, 191, 0.6)'
              : 'rgba(251, 146, 60, 0.6)',
          label: `${f.direction === 'BULLISH' ? '+FVG' : '-FVG'}`,
          labelColor:
            f.direction === 'BULLISH'
              ? 'rgba(94, 234, 212, 0.95)'
              : 'rgba(253, 186, 116, 0.95)',
        });
      }
    }

    if (showOrderBlocks && activeTfPattern) {
      const obs = activeTfPattern.orderBlocks
        .filter((o) => o.status !== 'INVALIDATED')
        .slice(-2);
      for (const ob of obs) {
        bands.push({
          id: `band-${ob.id}`,
          low: ob.low,
          high: ob.high,
          fillColor:
            ob.direction === 'BULLISH'
              ? 'rgba(34, 211, 238, 0.11)'
              : 'rgba(232, 121, 249, 0.11)',
          borderColor:
            ob.direction === 'BULLISH'
              ? 'rgba(34, 211, 238, 0.5)'
              : 'rgba(232, 121, 249, 0.5)',
          label: `${ob.direction === 'BULLISH' ? '+OB' : '-OB'}`,
          labelColor:
            ob.direction === 'BULLISH'
              ? 'rgba(103, 232, 249, 0.9)'
              : 'rgba(240, 171, 252, 0.9)',
        });
      }
    }

    primitive.setBands(bands);
  }, [activeTfPattern, ict, mtfSignal, showPremDisc, showFibOte, showFvgs, showOrderBlocks]);

  // Update horizontal price lines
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

    const addLine = (
      price: number | null | undefined,
      color: string,
      title: string,
      style: LineStyle,
      lineWidth: 1 | 2 = 1,
    ) => {
      if (price === null || price === undefined || !Number.isFinite(price) || price <= 0) return;
      priceLinesRef.current.push(
        candleSeries.createPriceLine({
          price,
          color,
          lineWidth,
          lineStyle: style,
          axisLabelVisible: Boolean(title),
          title,
        }),
      );
    };

    if (showLevels) {
      addLine(nearestResistance, '#FB7185', 'RES', LineStyle.Dashed);
      addLine(nearestSupport, '#34D399', 'SUP', LineStyle.Dashed);
      addLine(
        barrierPrice,
        '#F59E0B',
        barrierDirection === 'UP' ? 'L-BARRIER' : 'U-BARRIER',
        LineStyle.Dotted,
        2,
      );
    }

    if (showLiquidity) {
      const bsl = activeTfPattern?.bslLevels[0] ?? ict?.bslLevels[0];
      const ssl = activeTfPattern?.sslLevels[0] ?? ict?.sslLevels[0];
      addLine(bsl, '#F43F5E', 'BSL', LineStyle.LargeDashed);
      addLine(ssl, '#10B981', 'SSL', LineStyle.LargeDashed);
      const eqh = (activeTfPattern?.equalLevels ?? ict?.equalLevels ?? []).find(
        (e) => e.type === 'EQH' && !e.swept,
      );
      const eql = (activeTfPattern?.equalLevels ?? ict?.equalLevels ?? []).find(
        (e) => e.type === 'EQL' && !e.swept,
      );
      addLine(eqh?.price, '#FB923C', 'EQH', LineStyle.SparseDotted);
      addLine(eql?.price, '#2DD4BF', 'EQL', LineStyle.SparseDotted);
    }

    const fib = mtfSignal?.activeFibOte ?? activeTfPattern?.fibOte ?? null;
    if (showFibOte && fib) {
      for (const lvl of fib.levels) {
        if (lvl.label === '70.5%' || lvl.label === '62%' || lvl.label === '79%' || lvl.label === '50%') {
          addLine(
            lvl.price,
            lvl.label === '70.5%' ? '#38BDF8' : '#0284C7',
            `Fib ${lvl.label}`,
            lvl.label === '70.5%' ? LineStyle.Solid : LineStyle.Dotted,
          );
        }
      }
    }

    if (showTradeLines) {
      const pref = mtfSignal?.tradePlan?.preferredEntry ?? mtfSignal?.entryZone?.midpoint;
      const sl = mtfSignal?.stopLoss ?? ictSignal?.invalidationLevel;
      const tp1 = mtfSignal?.target1 ?? ictSignal?.liquidityTarget;
      const tp2 = mtfSignal?.target2 ?? ictSignal?.nextOpposingLiquidity;
      addLine(pref, '#38BDF8', 'PREF ENTRY', LineStyle.Solid);
      addLine(sl, '#E879F9', 'SL / INV', LineStyle.SparseDotted, 2);
      addLine(tp1, '#10B981', 'TARGET 1', LineStyle.Dashed);
      addLine(tp2, '#34D399', 'TARGET 2', LineStyle.Dotted);
    }
  }, [
    nearestSupport,
    nearestResistance,
    barrierPrice,
    barrierDirection,
    showLevels,
    showLiquidity,
    showFibOte,
    showTradeLines,
    activeTfPattern,
    ict,
    ictSignal,
    mtfSignal,
  ]);

  const displayBar = hoveredCandle ?? activeCandles[activeCandles.length - 1] ?? null;

  const toggleItems: { label: string; active: boolean; onToggle: () => void; color: string }[] = [
    { label: 'Swings', active: showSwings, onToggle: () => toggleOverlay('swings'), color: 'emerald' },
    { label: 'BOS/MSS/CISD', active: showShifts, onToggle: () => toggleOverlay('shifts'), color: 'sky' },
    { label: 'BSL/SSL', active: showLiquidity, onToggle: () => toggleOverlay('liquidity'), color: 'rose' },
    { label: 'Sweeps', active: showSweeps, onToggle: () => toggleOverlay('sweeps'), color: 'amber' },
    { label: 'FVGs', active: showFvgs, onToggle: () => toggleOverlay('fvgs'), color: 'teal' },
    { label: 'Order Blocks', active: showOrderBlocks, onToggle: () => toggleOverlay('orderBlocks'), color: 'cyan' },
    { label: 'Prem/Disc', active: showPremDisc, onToggle: () => toggleOverlay('premDisc'), color: 'rose' },
    { label: 'Fib OTE', active: showFibOte, onToggle: () => toggleOverlay('fibOte'), color: 'sky' },
    { label: 'Entry/SL/TP', active: showTradeLines, onToggle: () => toggleOverlay('tradeLines'), color: 'fuchsia' },
    { label: 'EMA9', active: showEma9, onToggle: () => toggleOverlay('ema9'), color: 'sky' },
    { label: 'EMA21', active: showEma21, onToggle: () => toggleOverlay('ema21'), color: 'amber' },
    { label: 'EMA50', active: showEma50, onToggle: () => toggleOverlay('ema50'), color: 'violet' },
    { label: 'S/R & Barrier', active: showLevels, onToggle: () => toggleOverlay('levels'), color: 'emerald' },
  ];

  const anyOverlayActive = toggleItems.some((item) => item.active);

  return (
    <div className="rounded-xl border border-slate-800 bg-[#09101D] overflow-hidden">
      {/* Timeframe Switcher (all 8 candle timeframes 1m..1W) */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-slate-800/90 bg-[#0C1322]">
        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#060B14] border border-slate-800 overflow-x-auto max-w-full">
          {ALL_CHART_INTERVALS.map((iv) => (
            <button
              key={iv}
              type="button"
              onClick={() => onIntervalChange(iv)}
              className={`min-h-[36px] px-2.5 text-xs font-mono font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 uppercase ${
                interval === iv
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              {iv}
            </button>
          ))}
        </div>

        <span className="text-[11px] font-mono text-slate-400 whitespace-nowrap">
          Viewing {interval.toUpperCase()} ({activeCandles.length} bars)
          {activeTfPattern ? ` · Bias: ${activeTfPattern.bias}` : ''}
        </span>
      </div>

      {/* Individual Chart Overlay Toggles (All OFF by default) */}
      <div className="flex items-center gap-1.5 px-3 py-2 border-b border-slate-800/70 bg-[#0A111E] overflow-x-auto">
        {anyOverlayActive && (
          <button
            type="button"
            onClick={clearAllOverlays}
            className="min-h-[32px] px-2.5 text-[11px] font-mono rounded border border-rose-500/40 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 transition-colors whitespace-nowrap shrink-0"
          >
            All Off
          </button>
        )}
        {toggleItems.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={item.onToggle}
            className={`min-h-[32px] px-2.5 text-[11px] font-mono rounded border transition-colors whitespace-nowrap shrink-0 ${
              item.active
                ? 'border-sky-500/40 bg-sky-500/15 text-sky-200'
                : 'border-slate-800 bg-[#060B14] text-slate-500 hover:text-slate-300'
            }`}
          >
            {item.label}
          </button>
        ))}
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
          <span className="text-slate-500">Loading {interval.toUpperCase()} candle history...</span>
        )}
        <span className="text-[11px] text-slate-500 truncate">
          {activeTfPattern?.trendStructure ?? 'Waiting for structure'}
        </span>
      </div>

      {/* Chart Canvas */}
      <div className={`relative w-full ${heightClass}`}>
        <div ref={containerRef} className="w-full h-full" />
        {activeCandles.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#09101D]/90 text-sm text-slate-400 px-4 text-center">
            Waiting for Deriv {interval.toUpperCase()} historical candles...
          </div>
        )}
      </div>
    </div>
  );
}
