#!/usr/bin/env node
/**
 * Persistent Deriv tick collector for Volatility 100 (1s).
 * Requires Node 22+ (global WebSocket), SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.
 * Run as an always-on process (Docker, Railway, Render worker, VPS), never as a Vercel Function.
 */
const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SYMBOL_OVERRIDE = process.env.DERIV_SYMBOL || "";
const WS_URL = "wss://api.derivws.com/trading/v1/options/ws/public";
const BATCH_SIZE = 250;
const FLUSH_MS = 5000;

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}
if (typeof WebSocket === "undefined") {
  console.error("Node 22+ is required for the built-in WebSocket client.");
  process.exit(1);
}

let socket;
let symbol = SYMBOL_OVERRIDE;
let buffer = [];
let reconnectTimer;
let flushTimer;
let heartbeatTimer;
let reconnectAttempt = 0;
let stopping = false;
let lastEpoch = 0;

async function flush() {
  if (!symbol || buffer.length === 0) return;
  const batch = buffer.splice(0, BATCH_SIZE);
  try {
    const response = await fetch(`${SUPABASE_URL}/functions/v1/market-tick-ingest`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        apikey: SERVICE_KEY,
        authorization: `Bearer ${SERVICE_KEY}`,
      },
      body: JSON.stringify({ symbol, source: "deriv-live-worker", ticks: batch }),
    });
    if (!response.ok) {
      const detail = await response.text();
      throw new Error(`Ingest HTTP ${response.status}: ${detail}`);
    }
    const result = await response.json();
    console.log(`Archived ${result.accepted} ticks for ${symbol}`);
  } catch (error) {
    console.error("Tick batch upload failed; returning batch to queue:", error);
    buffer = [...batch, ...buffer].slice(-5000);
  }
}

function scheduleReconnect() {
  if (stopping || reconnectTimer) return;
  const delay = Math.min(30000, 1000 * 2 ** Math.min(reconnectAttempt++, 5));
  reconnectTimer = setTimeout(() => { reconnectTimer = undefined; connect(); }, delay);
}

function connect() {
  if (stopping) return;
  socket = new WebSocket(WS_URL);
  socket.addEventListener("open", () => {
    reconnectAttempt = 0;
    socket.send(JSON.stringify({ active_symbols: "brief" }));
    heartbeatTimer = setInterval(() => {
      if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ ping: 1 }));
    }, 20000);
    console.log("Connected to Deriv public market feed");
  });
  socket.addEventListener("message", (event) => {
    let payload;
    try { payload = JSON.parse(String(event.data)); } catch { return; }
    if (payload.error) {
      console.error("Deriv API error:", payload.error.message || payload.error.code);
      return;
    }
    if (Array.isArray(payload.active_symbols)) {
      const found = payload.active_symbols.find((item) =>
        /volatility\s*100\s*\(1s\)/i.test(item.underlying_symbol_name || item.display_name || "")
      );
      const resolved = symbol || found?.underlying_symbol || found?.symbol;
      if (!resolved) {
        console.error("Volatility 100 (1s) was not found in active_symbols.");
        socket.close();
        return;
      }
      symbol = resolved;
      console.log("Subscribing to", symbol);
      socket.send(JSON.stringify({ ticks: symbol, subscribe: 1 }));
      return;
    }
    if (payload.tick) {
      const tick = payload.tick;
      const epoch = Number(tick.epoch);
      const quote = Number(tick.quote);
      if (!Number.isSafeInteger(epoch) || !Number.isFinite(quote) || quote <= 0) return;
      if (epoch < lastEpoch) return;
      lastEpoch = Math.max(lastEpoch, epoch);
      buffer.push({ epoch, quote });
      if (buffer.length >= BATCH_SIZE) void flush();
    }
  });
  socket.addEventListener("error", () => console.error("Deriv WebSocket transport error"));
  socket.addEventListener("close", () => {
    clearInterval(heartbeatTimer);
    console.warn("Deriv feed disconnected; reconnecting");
    scheduleReconnect();
  });
}

flushTimer = setInterval(() => void flush(), FLUSH_MS);
connect();

async function shutdown() {
  if (stopping) return;
  stopping = true;
  clearInterval(flushTimer);
  clearInterval(heartbeatTimer);
  clearTimeout(reconnectTimer);
  try { socket?.close(); } catch {}
  await flush();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
