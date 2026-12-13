# Token Monitor

A Solana token monitoring and research application with CoinGecko/GeckoTerminal market data, Helius transaction monitoring, wallet analysis and paper portfolios. Some research features depend on data or coverage that is not yet available; see [implementation status](IMPLEMENTATION_STATUS.md) and the [feature registry](docs/FEATURES_AND_CHANGELOG.md).

## Data sources and coverage

- **Live Monitor:** token metadata uses CoinGecko/GeckoTerminal when complete, with a Helius fallback. Helius WebSocket transaction subscription delivered to the browser through SSE; historical pages use Helius enhanced transactions. A Helius key is required. If subscription access fails, Auto refresh checks the latest 100 raw Helius transactions every 10 seconds after each response. The interface shows the source, polling mode and last update. Busy periods can have gaps.
- **Early Radar and token research:** CoinGecko onchain pool/token endpoints, with GeckoTerminal public fallback when no CoinGecko key is configured. Signals are heuristics based on the sampled pools, not validated forecasts.
- **Wallet Radar:** Solana RPC for SPL/Token-2022 balances, CoinGecko for market enrichment and, on eligible plans, wallet balances, swaps, transfers and PnL. Native SOL transfers are not included in CoinGecko token transfers.
- **Smart Money:** Solana RPC verification and Helius transaction history. CoinGecko data is not equivalent to the full Helius transaction and wallet history.
- **Tokenized stocks:** exact mint and symbol matches between the official xStocks product pages and CoinGecko, with initialized mint verification through Solana RPC. If issuer pagination fails, only the first-page subset is used and labeled. Other issuers are not covered. Traditional equity reference prices are unavailable.
- **Personal features:** authenticated favorites and demo portfolios use PostgreSQL. Price-alert rules are checked by a running server and while `/alerts` is open; serverless instances may stop between requests. Events appear in-app; no external delivery is configured. Paper trading never places onchain orders.

See [provider coverage and implementation status](IMPLEMENTATION_STATUS.md) for cache intervals, historical coverage and limitations. Never expose provider keys to browser code or commit credentials.

## Local setup

```bash
npm install
cp .env.local.example .env.local
bash scripts/local-postgres.sh start
# Edit .env.local and provide DATABASE_URL, server-side keys and NEXTAUTH_SECRET.
npm run dev
```

Open `http://localhost:3000`. Configure `COINGECKO_PRO_API_KEY` or `COINGECKO_DEMO_API_KEY`; `COINGECKO_API_KEY` also works with `COINGECKO_API_PLAN=pro` or `demo`. Without a CoinGecko key the onchain public GeckoTerminal fallback has different coverage. Configure `HELIUS_API_KEY` for live monitoring and Helius history, and optionally `SOLANA_RPC_URL` for Solana account scanning. Provider plans determine endpoint access and limits.

Wallet authentication requires `NEXTAUTH_SECRET` and `NEXTAUTH_URL`; Google sign-in additionally requires `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` and a matching redirect URI. See [Google OAuth setup](docs/guides/GOOGLE_OAUTH.md). Put secrets in `.env.local` or deployment secret settings, never in the repository.

Use [PostgreSQL setup](docs/guides/POSTGRES.md) for local storage, the SQLite importer and Supabase transfer. Set server-only `DATABASE_URL` before starting the app.

## Main routes

See the [route inventory](docs/ROUTES.md) for page and handler paths and the [public API guide](docs/guides/PUBLIC_API.md) for response fields.

- `/` — Live Monitor, Early Radar, Wallet Radar and Smart Money.
- `/analytics`, `/analytics/discovery`, `/analytics/events` — current market research and heuristic events.
- `/tokens/:mint`, `/compare` — token intelligence and comparison.
- `/stocks` — limited verified xStocks market universe.
- `/watchlist`, `/account`, `/alerts` — personal features.
- `/portfolios` — paper-trading portfolios.
- `/api/v1/tokens/:mint/coverage` — observed price-sample coverage; it does not claim continuous market history.

See [public API guide](docs/guides/PUBLIC_API.md) and [UI/UX specification](docs/UI_UX_SPECIFICATION.md). Other incomplete navigation routes display their missing dependency.

## Checks

Set `TEST_DATABASE_URL` to a local PostgreSQL instance with database creation privileges for isolated tests.

```bash
npx tsc --noEmit --incremental false
npm run test:portfolios
npx tsx tests/verify_coingecko_features.ts
npx tsx tests/verify_helius_history.ts
npx tsx tests/verify_token_info_providers.ts
npx tsx tests/verify_wallet_auth_and_favorites.ts
npx tsx tests/verify_wallet_profile_provider.ts
npx tsx tests/verify_wallet_audit_pagination.ts
npx tsx tests/verify_price_alerts.ts
npx tsx tests/verify_quote_freshness.ts
npx tsx tests/verify_portfolio_orders.ts
npx tsx tests/verify_portfolio_migration.ts
npx tsx tests/verify_stock_analytics.ts
npx tsx tests/verify_observations_and_registry.ts
npx tsx tests/verify_personal_ownership.ts
npx tsx tests/verify_smart_money.ts
npx tsx tests/verify_token_display.ts
npx tsx tests/verify_ohlcv_selection.ts
npx tsx tests/verify_google_config.ts
npx tsx tests/verify_google_callbacks.ts
npx tsx tests/verify_coverage_api.ts
npx tsx tests/verify_portfolio_metrics.ts
npx tsx tests/verify_guest_favorites.ts
npm run build
node tests/verify_standalone.mjs
node tests/verify_route_inventory.mjs
```

The HTTP and browser checks in `tests/verify_http_sessions.ts` and `tests/verify_browser_cdp.mjs` require a running isolated local server (and Chrome with a debugging port for the latter). The default test server listens on 127.0.0.1 port 3100. Use an isolated Chrome profile on port 9224. Live-provider checks use real API quota.

- `TEST_LIVE_QUOTES=1` enables real quotes for the HTTP paper-trading checks.
- `TEST_PAPER_UI=1` tests creating an in-app alert, its saved event, a paper purchase, sale and limit cancellation in Chrome. Use only with an isolated local app database.
- `TEST_LIVE_MONITOR=1` exercises polling and wallet tabs in Chrome. It expects a Helius key with history access and a rejected transaction subscription.
- `TEST_LIVE_RADAR=1` exercises a positive signal, browser navigation and token selection. It requires at least one current qualifying pool.

Run `node tests/verify_deployed_app.mjs` for read-only checks against the public site. Set `TEST_PUBLIC_ORIGIN` to target a different deployment with Google configured.
