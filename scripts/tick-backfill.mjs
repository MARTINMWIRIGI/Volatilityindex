#!/usr/bin/env node
/** Bounded Deriv ticks_history backfill. Provider retention/limits apply; no unlimited-history claims. */
const url = process.env.DERIV_WS_URL || "wss://api.derivws.com/trading/v1/options/ws/public";
const supabase = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const symbol = process.env.DERIV_SYMBOL;
const from = Number(process.env.BACKFILL_FROM_EPOCH);
const to = Number(process.env.BACKFILL_TO_EPOCH || Math.floor(Date.now() / 1000));
const pageSize = Math.max(100, Math.min(5000, Number(process.env.BACKFILL_PAGE_SIZE || 1000)));

if (!supabase || !key || !symbol || !Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from >= to) {
  console.error("Set SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, DERIV_SYMBOL, BACKFILL_FROM_EPOCH and optional BACKFILL_TO_EPOCH.");
  process.exit(1);
}

const ws = new WebSocket(url);
let id = 0;
const pending = new Map();

function request(payload) {
  return new Promise((resolve, reject) => {
    const reqId = ++id;
    const timer = setTimeout(() => {
      pending.delete(reqId);
      reject(new Error("Deriv request timed out"));
    }, 20000);
    pending.set(reqId, { resolve, reject, timer });
    ws.send(JSON.stringify({ ...payload, req_id: reqId }));
  });
}

ws.addEventListener("open", async () => {
  try {
    // Deriv may cap a response below count and returns the latest ticks in the
    // requested range. Move the end boundary backwards to retrieve older pages.
    let pageEnd = to;
    let total = 0;
    let pages = 0;

    while (pageEnd > from) {
      if (++pages > 100) throw new Error("Backfill stopped after 100 pages; check provider pagination.");

      const result = await request({
        ticks_history: symbol,
        style: "ticks",
        start: from,
        end: String(pageEnd),
        count: pageSize,
        adjust_start_time: 1
      });

      if (result.error) throw new Error(result.error.message);

      const history = result.history || {};
      const times = history.times || [];
      const prices = history.prices || [];
      if (!times.length) break;

      const rows = times.map((epoch, i) => ({
        epoch: Number(epoch),
        quote: Number(prices[i])
      })).filter(t => Number.isSafeInteger(t.epoch) && Number.isFinite(t.quote) && t.quote > 0);

      if (!rows.length) break;

      for (let i = 0; i < rows.length; i += 250) {
        const batch = rows.slice(i, i + 250);
        const response = await fetch(supabase + "/functions/v1/market-tick-ingest", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            apikey: key,
            authorization: "Bearer " + key
          },
          body: JSON.stringify({
            symbol,
            source: "deriv-historical-backfill",
            ticks: batch
          })
        });
        if (!response.ok) {
          throw new Error("Ingest failed " + response.status + ": " + await response.text());
        }
      }

      const first = Math.min(...rows.map(t => t.epoch));
      const last = Math.max(...rows.map(t => t.epoch));
      total += rows.length;
      console.log("Backfilled page", pages, "with", rows.length, "ticks; total", total, "range", first, "to", last);

      if (first <= from || first >= pageEnd) break;
      pageEnd = first - 1;
    }

    console.log("Backfill finished. Imported", total, "provider-returned ticks across", pages, "pages.");
    ws.close();
  } catch (error) {
    console.error(error);
    ws.close();
    process.exitCode = 1;
  }
});

ws.addEventListener("message", event => {
  let payload;
  try {
    payload = JSON.parse(String(event.data));
  } catch {
    return;
  }
  const slot = payload.req_id && pending.get(payload.req_id);
  if (slot) {
    clearTimeout(slot.timer);
    pending.delete(payload.req_id);
    slot.resolve(payload);
  }
});

ws.addEventListener("error", () => {
  console.error("Deriv WebSocket error");
  process.exitCode = 1;
});
