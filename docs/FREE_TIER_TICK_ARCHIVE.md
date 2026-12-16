# Free-tier tick archive

This project uses GitHub Actions for **hourly, bounded historical tick collection** rather than a continuously running paid worker.

## Required GitHub Actions secrets

In GitHub, open **Settings → Secrets and variables → Actions → New repository secret** and add:

- `SUPABASE_URL`: `https://rgiqbbcwbqqjkzzqyfdf.supabase.co`
- `SUPABASE_SERVICE_ROLE_KEY`: the Supabase service-role key. Keep it in GitHub Secrets only; never commit it or paste it into chat.

Optional repository variable:

- `DERIV_SYMBOL`: defaults to `1HZ100V` (verify this symbol against Deriv's active-symbol list for the account/market).

## Running

The workflow runs hourly and can also be started manually from **Actions → Scheduled Deriv tick archive → Run workflow**. Each run requests a rolling two-hour overlap so a delayed schedule can recover recent ticks; database uniqueness/upsert behavior should make repeated ticks safe.

This is not a continuous recorder. Ticks between scheduled runs are recovered only if Deriv still makes them available through `ticks_history`. Provider retention, response limits, GitHub Actions quotas, and Supabase free-tier quotas apply. A successful workflow run is not proof that every tick since the previous run was available.

## Live terminal

The browser continues to use the Deriv public WebSocket while the terminal is open. The scheduled archive is separate and must never be presented as a live feed. The terminal must show connection and data-age status.

## Cost guardrails

- No Render worker, paid cron service, paid database, or paid trade execution.
- Do not add a paid service without explicit approval.
- The workflow uses GitHub-hosted runners and is subject to the repository's included Actions minutes and usage limits.
