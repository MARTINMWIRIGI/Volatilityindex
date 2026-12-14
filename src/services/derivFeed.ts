import {
  aggregateCandles,
  mergeTickIntoIntervalCandles,
  normalizeDailyCandles,
} from '../engine/candleAggregator';
import type { ChartInterval, ConnectionStatus, InstrumentInfo, OhlcCandle, TickData } from '../types/trading';

export const DERIV_PUBLIC_WS_URL = 'wss://api.derivws.com/trading/v1/options/ws/public';

interface ActiveSymbolRaw {
  underlying_symbol?: string;
  symbol?: string;
  underlying_symbol_name?: string;
  display_name?: string;
  market?: string;
  submarket?: string;
  pip_size?: number;
  exchange_is_open?: number;
  is_trading_suspended?: number;
}

interface CandleRaw {
  epoch: number;
  open: number | string;
  high: number | string;
  low: number | string;
  close: number | string;
}

interface TickRaw {
  epoch: number;
  quote: number | string;
  ask?: number | string;
  bid?: number | string;
  id?: string;
  pip_size?: number;
  symbol: string;
}

export interface DerivFeedState {
  status: ConnectionStatus;
  isStale: boolean;
  errorMessage: string | null;
  instrument: InstrumentInfo | null;
  candles1m: OhlcCandle[];
  candles5m: OhlcCandle[];
  candles15m: OhlcCandle[];
  candlesByInterval: Record<ChartInterval, OhlcCandle[]>;
  latestTick: TickData | null;
  previousTickQuote: number | null;
  lastTickReceivedAt: number | null;
}

type Listener = (state: DerivFeedState) => void;

const MAX_CANDLES = 500;
const STALE_THRESHOLD_MS = 5000;
const DEAD_SOCKET_MS = 14000;
const HEARTBEAT_INTERVAL_MS = 22000;

export function mergeTickIntoCandles(
  candles: OhlcCandle[],
  tickEpoch: number,
  quote: number,
  granularitySec: number,
): OhlcCandle[] {
  const intervalMap: Record<number, ChartInterval> = {
    60: '1m',
    300: '5m',
    900: '15m',
    1800: '30m',
    3600: '1h',
    14400: '4h',
    86400: '1d',
    604800: '1w',
  };
  const interval = intervalMap[granularitySec];
  if (interval) {
    return mergeTickIntoIntervalCandles(candles, tickEpoch, quote, interval, MAX_CANDLES);
  }
  if (candles.length === 0) return candles;
  const bucketEpoch = Math.floor(tickEpoch / granularitySec) * granularitySec;
  const last = candles[candles.length - 1];
  if (bucketEpoch < last.epoch) return candles;
  if (bucketEpoch === last.epoch) {
    const next = candles.slice();
    next[next.length - 1] = {
      epoch: last.epoch,
      open: last.open,
      high: Math.max(last.high, quote),
      low: Math.min(last.low, quote),
      close: quote,
    };
    return next;
  }
  const next = [
    ...candles,
    { epoch: bucketEpoch, open: quote, high: quote, low: quote, close: quote },
  ];
  return next.length > MAX_CANDLES ? next.slice(next.length - MAX_CANDLES) : next;
}

const EMPTY_CANDLES_MAP: Record<ChartInterval, OhlcCandle[]> = {
  '1m': [],
  '5m': [],
  '15m': [],
  '30m': [],
  '1h': [],
  '4h': [],
  '1d': [],
  '1w': [],
};

export class DerivMarketFeed {
  private ws: WebSocket | null = null;
  private listeners = new Set<Listener>();
  private reconnectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private staleCheckTimer: number | null = null;
  private reconnectAttempt = 0;
  private destroyed = false;
  private subscriptionId: string | null = null;
  private lastTickEpoch = 0;
  private lastTickId: string | null = null;
  private onlineHandler: (() => void) | null = null;
  private offlineHandler: (() => void) | null = null;

  private state: DerivFeedState = {
    status: 'DISCONNECTED',
    isStale: false,
    errorMessage: null,
    instrument: null,
    candles1m: [],
    candles5m: [],
    candles15m: [],
    candlesByInterval: { ...EMPTY_CANDLES_MAP },
    latestTick: null,
    previousTickQuote: null,
    lastTickReceivedAt: null,
  };

  public getState(): DerivFeedState {
    return this.state;
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(partial: Partial<DerivFeedState>) {
    this.state = { ...this.state, ...partial };
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  public start() {
    this.destroyed = false;
    this.startStaleMonitor();
    this.attachNetworkListeners();
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.emit({
        status: 'DISCONNECTED',
        isStale: true,
        errorMessage: 'Browser is offline. Waiting for internet connectivity to reconnect Deriv feed.',
      });
      return;
    }
    this.connect(false);
  }

  public stop() {
    this.destroyed = true;
    this.clearTimers();
    this.detachNetworkListeners();
    if (this.staleCheckTimer !== null) {
      window.clearInterval(this.staleCheckTimer);
      this.staleCheckTimer = null;
    }
    this.closeSocket();
    this.emit({ status: 'DISCONNECTED', isStale: false });
  }

  public manualReconnect() {
    this.reconnectAttempt = 0;
    this.closeSocket();
    this.connect(true);
  }

  private attachNetworkListeners() {
    if (typeof window === 'undefined' || this.onlineHandler) return;
    this.onlineHandler = () => {
      if (this.destroyed) return;
      this.reconnectAttempt = 0;
      this.emit({
        status: 'RECONNECTING',
        errorMessage: null,
      });
      this.closeSocket();
      this.connect(true);
    };
    this.offlineHandler = () => {
      if (this.destroyed) return;
      this.clearTimers();
      this.closeSocket();
      this.emit({
        status: 'DISCONNECTED',
        isStale: true,
        errorMessage: 'Internet connection lost. Offline cached workspace remains active.',
      });
    };
    window.addEventListener('online', this.onlineHandler);
    window.addEventListener('offline', this.offlineHandler);
  }

  private detachNetworkListeners() {
    if (typeof window === 'undefined') return;
    if (this.onlineHandler) {
      window.removeEventListener('online', this.onlineHandler);
      this.onlineHandler = null;
    }
    if (this.offlineHandler) {
      window.removeEventListener('offline', this.offlineHandler);
      this.offlineHandler = null;
    }
  }

  private clearTimers() {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private closeSocket() {
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN && this.subscriptionId) {
          this.ws.send(JSON.stringify({ forget: this.subscriptionId }));
        }
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onerror = null;
        this.ws.onclose = null;
        this.ws.close();
      } catch {
        // Ignore socket teardown errors
      }
      this.ws = null;
    }
    this.subscriptionId = null;
  }

  private startStaleMonitor() {
    if (this.staleCheckTimer !== null) return;
    this.staleCheckTimer = window.setInterval(() => {
      if (this.destroyed) return;
      const { status, lastTickReceivedAt, isStale } = this.state;
      if (status !== 'LIVE' || lastTickReceivedAt === null) return;

      const elapsed = Date.now() - lastTickReceivedAt;
      if (elapsed > DEAD_SOCKET_MS) {
        this.emit({
          status: 'RECONNECTING',
          isStale: true,
          errorMessage: 'No live ticks received for 14s. Reconnecting feed...',
        });
        this.closeSocket();
        this.scheduleReconnect();
      } else if (elapsed > STALE_THRESHOLD_MS && !isStale) {
        this.emit({ isStale: true });
      }
    }, 1000);
  }

  private connect(isRetry: boolean) {
    if (this.destroyed) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.emit({
        status: 'DISCONNECTED',
        isStale: true,
        errorMessage: 'Offline mode active. Will automatically reconnect when online.',
      });
      return;
    }

    this.clearTimers();
    this.closeSocket();

    this.emit({
      status: isRetry ? 'RECONNECTING' : 'CONNECTING',
      errorMessage: null,
    });

    try {
      const socket = new WebSocket(DERIV_PUBLIC_WS_URL);
      this.ws = socket;

      socket.onopen = () => {
        if (this.destroyed || this.ws !== socket) return;
        this.reconnectAttempt = 0;
        socket.send(JSON.stringify({ active_symbols: 'brief' }));

        this.heartbeatTimer = window.setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ ping: 1 }));
          }
        }, HEARTBEAT_INTERVAL_MS);
      };

      socket.onmessage = (event) => {
        if (this.destroyed || this.ws !== socket) return;
        try {
          const payload = JSON.parse(event.data as string);
          this.handleMessage(socket, payload);
        } catch {
          // Ignore malformed JSON frames
        }
      };

      socket.onerror = () => {
        if (this.destroyed || this.ws !== socket) return;
        this.emit({
          errorMessage: 'WebSocket transport error on Deriv public endpoint.',
        });
      };

      socket.onclose = () => {
        if (this.destroyed || this.ws !== socket) return;
        this.clearTimers();
        this.ws = null;
        this.subscriptionId = null;
        this.emit({
          status: 'RECONNECTING',
          isStale: true,
        });
        this.scheduleReconnect();
      };
    } catch {
      this.emit({
        status: 'RECONNECTING',
        errorMessage: 'Unable to open WebSocket connection to Deriv.',
      });
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect() {
    if (this.destroyed || this.reconnectTimer !== null) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const delayMs = Math.min(10000, 1500 * Math.pow(1.5, this.reconnectAttempt));
    this.reconnectAttempt += 1;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect(true);
    }, delayMs);
  }

  private handleMessage(socket: WebSocket, payload: Record<string, unknown>) {
    if (payload.error && typeof payload.error === 'object') {
      const err = payload.error as { message?: string; code?: string };
      this.emit({
        errorMessage: err.message || `Deriv API error (${err.code || 'Unknown'})`,
      });
      return;
    }

    if (Array.isArray(payload.active_symbols)) {
      const symbols = payload.active_symbols as ActiveSymbolRaw[];
      const match =
        symbols.find((s) => {
          const name = s.underlying_symbol_name || s.display_name || '';
          return /^volatility\s*100\s*\(1s\)\s*index$/i.test(name.trim());
        }) ||
        symbols.find((s) => {
          const name = s.underlying_symbol_name || s.display_name || '';
          return /volatility\s*100\s*\(1s\)/i.test(name);
        });

      const resolvedSymbol = match?.underlying_symbol || match?.symbol;
      if (!match || !resolvedSymbol) {
        this.emit({
          status: 'DISCONNECTED',
          errorMessage: 'Volatility 100 (1s) instrument was not found in active_symbols.',
        });
        return;
      }

      const instrument: InstrumentInfo = {
        symbol: resolvedSymbol,
        displayName: match.underlying_symbol_name || match.display_name || 'Volatility 100 (1s) Index',
        market: match.market || 'synthetic_index',
        submarket: match.submarket || 'random_index',
        pipSize: typeof match.pip_size === 'number' ? match.pip_size : 0.01,
        exchangeIsOpen: Boolean(match.exchange_is_open ?? 1),
        isTradingSuspended: Boolean(match.is_trading_suspended ?? 0),
      };

      this.emit({ instrument });

      // Request real historical candles across all Deriv-supported granularities (1m .. 1d)
      const requests: { granularity: number; count: number }[] = [
        { granularity: 60, count: 500 },
        { granularity: 300, count: 400 },
        { granularity: 900, count: 350 },
        { granularity: 1800, count: 300 },
        { granularity: 3600, count: 300 },
        { granularity: 14400, count: 250 },
        { granularity: 86400, count: 366 },
      ];

      for (const req of requests) {
        socket.send(
          JSON.stringify({
            ticks_history: resolvedSymbol,
            adjust_start_time: 1,
            count: req.count,
            end: 'latest',
            granularity: req.granularity,
            style: 'candles',
            passthrough: { granularity: req.granularity },
          }),
        );
      }

      // Subscribe to live 1s ticks
      socket.send(
        JSON.stringify({
          ticks: resolvedSymbol,
          subscribe: 1,
        }),
      );
      return;
    }

    if (Array.isArray(payload.candles)) {
      const echo = (payload.echo_req as Record<string, unknown> | undefined) || {};
      const passthrough = (payload.passthrough as Record<string, unknown> | undefined) || {};
      const granularity = Number(passthrough.granularity ?? echo.granularity ?? 60);

      const byEpoch = new Map<number, OhlcCandle>();
      for (const c of payload.candles as CandleRaw[]) {
        const candle: OhlcCandle = {
          epoch: Number(c.epoch),
          open: Number(c.open),
          high: Number(c.high),
          low: Number(c.low),
          close: Number(c.close),
        };
        if (
          Number.isFinite(candle.epoch) &&
          Number.isFinite(candle.open) &&
          Number.isFinite(candle.high) &&
          Number.isFinite(candle.low) &&
          Number.isFinite(candle.close)
        ) {
          byEpoch.set(candle.epoch, candle);
        }
      }
      let parsed = Array.from(byEpoch.values()).sort((a, b) => a.epoch - b.epoch);

      if (granularity === 86400) {
        parsed = normalizeDailyCandles(parsed);
      }

      if (this.state.latestTick && parsed.length > 0) {
        parsed = mergeTickIntoCandles(
          parsed,
          this.state.latestTick.epoch,
          this.state.latestTick.quote,
          granularity,
        );
      }

      const nextMap = { ...this.state.candlesByInterval };
      const granToInterval: Record<number, ChartInterval> = {
        60: '1m',
        300: '5m',
        900: '15m',
        1800: '30m',
        3600: '1h',
        14400: '4h',
        86400: '1d',
      };
      const interval = granToInterval[granularity];
      if (!interval) return;

      nextMap[interval] = parsed;

      // Aggregate fallback lower -> higher TFs if higher TF hasn't arrived yet
      if (interval === '1m') {
        if (nextMap['5m'].length === 0) nextMap['5m'] = aggregateCandles(parsed, '5m');
        if (nextMap['15m'].length === 0) nextMap['15m'] = aggregateCandles(parsed, '15m');
        if (nextMap['30m'].length === 0) nextMap['30m'] = aggregateCandles(parsed, '30m');
      }
      if (interval === '1h' && nextMap['4h'].length === 0) {
        nextMap['4h'] = aggregateCandles(parsed, '4h');
      }
      // Aggregate Daily -> Weekly (Monday 00:00 UTC)
      if (interval === '1d') {
        nextMap['1w'] = aggregateCandles(parsed, '1w');
      }

      this.emit({
        candles1m: nextMap['1m'],
        candles5m: nextMap['5m'],
        candles15m: nextMap['15m'],
        candlesByInterval: nextMap,
      });
      return;
    }

    if (payload.tick && typeof payload.tick === 'object') {
      const raw = payload.tick as TickRaw;
      const epoch = Number(raw.epoch);
      const quote = Number(raw.quote);

      if (!Number.isFinite(epoch) || !Number.isFinite(quote)) return;

      if (epoch < this.lastTickEpoch) return;
      if (epoch === this.lastTickEpoch && (!raw.id || raw.id === this.lastTickId)) {
        return;
      }
      if (epoch === this.lastTickEpoch) return;

      this.lastTickEpoch = epoch;
      this.lastTickId = raw.id ?? null;

      const sub = payload.subscription as { id?: string } | undefined;
      if (sub?.id) {
        this.subscriptionId = sub.id;
      }

      const now = Date.now();
      const prevQuote = this.state.latestTick?.quote ?? null;
      const tick: TickData = {
        epoch,
        quote,
        ask: raw.ask !== undefined ? Number(raw.ask) : undefined,
        bid: raw.bid !== undefined ? Number(raw.bid) : undefined,
        id: raw.id,
        pipSize: raw.pip_size,
        symbol: raw.symbol,
        receivedAt: now,
      };

      const prevMap = this.state.candlesByInterval;
      const nextMap: Record<ChartInterval, OhlcCandle[]> = {
        '1m': mergeTickIntoIntervalCandles(prevMap['1m'], epoch, quote, '1m', MAX_CANDLES),
        '5m': mergeTickIntoIntervalCandles(prevMap['5m'], epoch, quote, '5m', MAX_CANDLES),
        '15m': mergeTickIntoIntervalCandles(prevMap['15m'], epoch, quote, '15m', MAX_CANDLES),
        '30m': mergeTickIntoIntervalCandles(prevMap['30m'], epoch, quote, '30m', MAX_CANDLES),
        '1h': mergeTickIntoIntervalCandles(prevMap['1h'], epoch, quote, '1h', MAX_CANDLES),
        '4h': mergeTickIntoIntervalCandles(prevMap['4h'], epoch, quote, '4h', MAX_CANDLES),
        '1d': mergeTickIntoIntervalCandles(prevMap['1d'], epoch, quote, '1d', MAX_CANDLES),
        '1w': mergeTickIntoIntervalCandles(prevMap['1w'], epoch, quote, '1w', MAX_CANDLES),
      };

      this.emit({
        status: 'LIVE',
        isStale: false,
        errorMessage: null,
        latestTick: tick,
        previousTickQuote: prevQuote,
        lastTickReceivedAt: now,
        candles1m: nextMap['1m'],
        candles5m: nextMap['5m'],
        candles15m: nextMap['15m'],
        candlesByInterval: nextMap,
      });
    }
  }
}
