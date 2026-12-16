# V100 Quant Intelligence — database setup

The dedicated Supabase project is `v100-quant-intelligence` (EU West). Its initial schema is provisioned in Supabase.

## Data model
- `market_tick_batches`: ingestion batch/archive metadata.
- `market_ticks`: normalized Deriv tick quotes with epoch timestamps.
- `market_candles`: derived OHLC candles by symbol and interval.
- `market_features`: versioned feature snapshots.
- `ict_setups`: deterministic ICT setup snapshots and outcomes.
- `backtest_runs` / `backtest_trades`: replay runs and trade-level outcomes.
- `manual_trade_journal`: user-owned manual journal rows protected by RLS.

## Required runtime configuration
Frontend (publishable/anon key only):
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

Trusted ingestion worker (server-side only):
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

Never expose the service-role key in Vite variables, browser code, Git, or client logs. Do not add secrets to this repository.

## Ingestion architecture
The browser should not be the durable tick collector. Run a separate always-on worker that:
1. subscribes to Deriv ticks and reconnects with bounded backoff;
2. normalizes and deduplicates by symbol/epoch/quote;
3. writes tick batches and derived candles using the service role;
4. records gaps, reconnects, source metadata and archive checksums;
5. periodically exports compressed tick batches to object storage and stores the archive URI.

Supabase database is provisioned, but no worker, object-storage bucket, historical backfill, or client integration is deployed by this schema alone.

## Safety and research rules
- All trade execution remains manual. No order-placement code should be added.
- AI may explain deterministic engine output; it must not alter quotes, scores, validation, or ENTER/WAIT/NO TRADE decisions.
- Backtests must be chronological and use tick replay to resolve intrabar TP/SL ordering. Candle-only ambiguous outcomes should be marked ambiguous, not optimistically scored.
- Keep Turbo contract/barrier payoff validation separate from structural ICT invalidation.
- Treat missing history and data gaps explicitly; never imply unlimited Deriv tick history.
