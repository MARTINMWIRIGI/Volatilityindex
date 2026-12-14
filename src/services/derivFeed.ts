import type { ConnectionStatus, InstrumentInfo, OhlcCandle, TickData } from '../types/trading';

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
  if (candles.length === 0) return candles;
  const bucketEpoch = Math.floor(tickEpoch / granularitySec) * granularitySec;
  const last = candles[candles.length - 1];

  if (bucketEpoch < last.epoch) {
    return candles;
  }

  if (bucketEpoch === last.epoch) {
    const updated: OhlcCandle = {
      epoch: last.epoch,
      open: last.open,
      high: Math.max(last.high, quote),
      low: Math.min(last.low, quote),
      close: quote,
    };
    const next = candles.slice();
    next[next.length - 1] = updated;
    return next;
  }

  const newCandle: OhlcCandle = {
    epoch: bucketEpoch,
    open: quote,
    high: quote,
    low: quote,
    close: quote,
  };
  const next = [...candles, newCandle];
  if (next.length > MAX_CANDLES) {
    return next.slice(next.length - MAX_CANDLES);
  }
  return next;
}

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

  private state: DerivFeedState = {
    status: 'DISCONNECTED',
    isStale: false,
    errorMessage: null,
    instrument: null,
    candles1m: [],
    candles5m: [],
    candles15m: [],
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
    this.connect(false);
  }

  public stop() {
    this.destroyed = true;
    this.clearTimers();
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

      // Request 300 historical 1-minute candles (primary analysis timeframe)
      socket.send(
        JSON.stringify({
          ticks_history: resolvedSymbol,
          adjust_start_time: 1,
          count: 300,
          end: 'latest',
          granularity: 60,
          style: 'candles',
          passthrough: { granularity: 60 },
        }),
      );

      // Request 5m and 15m history for chart interval selector
      socket.send(
        JSON.stringify({
          ticks_history: resolvedSymbol,
          adjust_start_time: 1,
          count: 200,
          end: 'latest',
          granularity: 300,
          style: 'candles',
          passthrough: { granularity: 300 },
        }),
      );
      socket.send(
        JSON.stringify({
          ticks_history: resolvedSymbol,
          adjust_start_time: 1,
          count: 150,
          end: 'latest',
          granularity: 900,
          style: 'candles',
          passthrough: { granularity: 900 },
        }),
      );

      // Subscribe to live ticks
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

      if (this.state.latestTick && parsed.length > 0) {
        parsed = mergeTickIntoCandles(
          parsed,
          this.state.latestTick.epoch,
          this.state.latestTick.quote,
          granularity,
        );
      }

      if (granularity === 60) {
        this.emit({ candles1m: parsed });
      } else if (granularity === 300) {
        this.emit({ candles5m: parsed });
      } else if (granularity === 900) {
        this.emit({ candles15m: parsed });
      }
      return;
    }

    if (payload.tick && typeof payload.tick === 'object') {
      const raw = payload.tick as TickRaw;
      const epoch = Number(raw.epoch);
      const quote = Number(raw.quote);

      if (!Number.isFinite(epoch) || !Number.isFinite(quote)) return;

      // Strict duplicate-tick protection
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

      const candles1m = mergeTickIntoCandles(this.state.candles1m, epoch, quote, 60);
      const candles5m = mergeTickIntoCandles(this.state.candles5m, epoch, quote, 300);
      const candles15m = mergeTickIntoCandles(this.state.candles15m, epoch, quote, 900);

      this.emit({
        status: 'LIVE',
        isStale: false,
        errorMessage: null,
        latestTick: tick,
        previousTickQuote: prevQuote,
        lastTickReceivedAt: now,
        candles1m,
        candles5m,
        candles15m,
      });
    }
  }
}
