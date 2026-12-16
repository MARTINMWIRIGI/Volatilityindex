# V100 Quant Intelligence — deployment runbook

## What is deployed
- Supabase project: `rgiqbbcwbqqjkzzqyfdf` (eu-west-1).
- Market tick ingestion Edge Function: `market-tick-ingest` (JWT verification enabled).
- Tick-to-candle database trigger for 1m, 5m, 15m, 30m, 1h, 4h and 1d bars.
- Vercel project: `volatilityindex`, linked to GitHub `MARTINMWIRIGI/Volatilityindex` on `main`.
- Browser-safe Supabase URL and publishable key are configured in Vercel for production, preview and development.

## Start the persistent tick collector
The Vercel frontend is not a persistent process. Run the collector as a separate always-on worker.

1. Deploy this repository's `Dockerfile.tick-worker` as a worker service on a persistent container host.
2. Set these server-side secrets in that host's secret manager:
   - `SUPABASE_URL=https://rgiqbbcwbqqjkzzqyfdf.supabase.co`
   - `SUPABASE_SERVICE_ROLE_KEY=<service role secret from Supabase project API settings>`
   - Optional `DERIV_SYMBOL=<resolved Volatility 100 (1s) symbol>`
3. Do not set the service-role key as a Vercel `VITE_*` variable and never commit it.
4. Start command: `node tick-worker.mjs` (Node 22+).
5. Check worker logs for "Connected to Deriv public market feed" and "Archived N ticks".
6. Verify that rows appear in `market_tick_batches`, `market_ticks`, and `market_candles`.

The worker discovers the Volatility 100 (1s) symbol from Deriv's `active_symbols` response unless `DERIV_SYMBOL` is set. It batches tick records in groups of up to 250 and retries failed uploads. It is not an unlimited historical tick provider.

## Edge Function secret and authorization
The Edge Function uses the Supabase project service role secret to write batches. The collector currently calls it with service-role bearer authorization; the function checks the exact bearer token. Keep the service role secret only in the persistent worker's secret store. Do not expose this function key in the browser.

## Frontend
The frontend can query read-only market tick, candle, feature, ICT setup and backtest tables through `src/services/supabaseMarketData.ts`. The browser has no write policy for market tables. Manual journal rows remain user-scoped by `auth.uid()`; journal cloud sync requires implementing/signing in with Supabase Auth before use.

## Historical data and validation limitations
- Deriv `ticks_history` availability and page limits are provider-controlled. Backfill must paginate only within data actually returned by Deriv and persist coverage metadata.
- Candle rollups are tick-derived once the worker is running. Existing live UI candles are still maintained by the browser feed.
- Tick replay and setup fingerprint/statistics modules are present, but historical backfill orchestration, walk-forward/Monte Carlo runner, calibrated production confidence, and an AI analyst UI/API are not yet wired into the app.
- No automated trade execution is implemented. Trade decisions remain manual; Turbo contract barrier/payout risk must be evaluated separately from structural ICT stops.
