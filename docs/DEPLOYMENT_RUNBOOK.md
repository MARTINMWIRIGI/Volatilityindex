# V100 Quant Intelligence — deployment runbook

## Live infrastructure
- Supabase project: `rgiqbbcwbqqjkzzqyfdf` (eu-west-1).
- `market-tick-ingest` Edge Function is active; it accepts service-role-authenticated batches only.
- Public market research tables have read-only SELECT policies. Browser clients cannot write ticks, candles, features, ICT setups or backtest records.
- Manual journal remains user-scoped and requires Supabase Auth before cloud sync.
- Vercel project `volatilityindex` is linked to `MARTINMWIRIGI/Volatilityindex` on `main`.

## Persistent live collector — external hosting action required
Deploy `Dockerfile.tick-worker` as an always-on Node 22 container/worker on Railway, Render, Fly.io or a VPS. Configure these secrets in that host (never in GitHub or browser variables):
- `SUPABASE_URL=https://rgiqbbcwbqqjkzzqyfdf.supabase.co`
- `SUPABASE_SERVICE_ROLE_KEY` — obtain from Supabase project API settings.
- Optional `DERIV_SYMBOL` — otherwise the worker discovers Volatility 100 (1s) using Deriv active_symbols.

Start command: `node tick-worker.mjs`. Health is confirmed only after logs show successful Deriv subscription and archived batches, and rows appear in `market_tick_batches`, `market_ticks` and `market_candles`. A successful container deployment alone is not proof of tick ingestion.

## Historical tick backfill
Run `node scripts/tick-backfill.mjs` from a trusted Node 22 environment with the same server-side Supabase secrets plus:
- `DERIV_SYMBOL` — exact symbol returned by Deriv active_symbols.
- `BACKFILL_FROM_EPOCH` — Unix seconds for the desired starting point.
- Optional `BACKFILL_TO_EPOCH` — defaults to current Unix time.
- Optional `BACKFILL_PAGE_SIZE` — defaults to 1,000; bounded to 100–5,000.

Deriv controls historical tick retention, pagination and availability. The script imports only ticks the provider returns; it cannot guarantee a particular historical depth. Review coverage and gaps before using data in research.

## Quant validation
- `src/backtesting/tickReplay.ts` replays observed tick sequences and distinguishes TP, SL, no-fill, expiry and ambiguous outcomes.
- `src/backtesting/walkForward.ts` builds chronological train/holdout windows without shuffling.
- `src/backtesting/monteCarlo.ts` bootstraps completed R-multiples to stress-test sequence risk; it is not a forecast.
- Run `bun run test`, `bun run lint` and `bun run build`. GitHub Actions runs these on pushes and pull requests.
- Do not label a heuristic confluence score as win probability. Do not promote a setup to ENTER based on small or in-sample samples.

## Frontend data
The app hydrates archived candles from Supabase when the Deriv symbol is discovered. Live browser candles take precedence over archived candles at matching epochs. Reads are anonymous/read-only; server credentials are not shipped to the browser.

## AI analyst and journal cloud sync
AI narrative generation is intentionally not enabled until a server-side Gemini key and authenticated/rate-limited endpoint are configured. Do not expose a Gemini key as a `VITE_*` variable. Supabase Auth sign-in and user-scoped journal sync also remain prerequisites for cross-device journal persistence.

## Trading safety
No automated trade execution exists. All decisions remain manual. ICT structural stops and targets are not Turbo contract barriers; evaluate barrier clearance, payout, duration and knock-out risk separately.
