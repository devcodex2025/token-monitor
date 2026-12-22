# Token Monitor Feature Registry and Changelog

This document is the living implementation registry for Token Monitor. It must
be updated for every future feature, route, API, data-provider integration,
authentication change, or database migration.

## Update policy

For every completed change, add or update an entry containing:

1. Feature name.
2. Implementation status.
3. User-facing routes.
4. Backend routes or services.
5. Real data sources and provider credentials.
6. Database/storage changes.
7. Automated tests and verification evidence.
8. Explicit unresolved dependencies.

Do not mark a feature complete if it relies on a mock, fabricated price,
fabricated identity, unverified mint, or incomplete acceptance criterion.
When a provider or credential is unavailable, record a visible unavailable state
and an exact dependency, not a success-shaped fallback.

## 2026-12-22 — Pricing and plan comparison

- `/pricing` compares Free, Standard and Premium. New Standard purchases cost 7 USDC for 30 days or 70 USDC upfront for 365 days. Premium costs 12 or 120 USDC. Annual savings are 16.67% against twelve 30-day purchases. Checkout displays the full quoted $TMR transfer before wallet approval.
- `GET /api/billing` publishes both price schedules. Prepare rejects stale totals before creating orders. Verification uses the units and billing period already stored in the order. Plan limits, grants and storage schema are unchanged.
- Local regression coverage uses disposable PostgreSQL and fixture Jupiter quotes and Solana transactions. Live wallet transfers are outside the test.

## 2026-12-22 — Supabase migration checks

The [portfolio import migration](../supabase/migrations/20261222014717_expand_demo_portfolio_import_to_50.sql) raises the limit from 12 to 50 assets. The [Radar migration](../supabase/migrations/20261222014718_radar_signals.sql) adds two private tables. After applying both migrations, we verified the new limit, row-level security, the append-only triggers and the runtime role’s read and insert privileges. Anonymous and authenticated browser roles have no schema access.

## 2026-12-21 — Radar 2.0 and public observations

- `/early-radar` shows up to four Watch Closely badges, ranked after strict matches. The four checks cover buy pressure, volume acceleration, 6h drift and liquidity. The flow score discounts thin buyer samples and more than three buys per buyer. A 3/4 result with missing data stays partial. The read-only holdings panel uses the connected address only on request and labels incomplete wallet samples.
- [Migration 20261222014718](../supabase/migrations/20261222014718_radar_signals.sql) adds append-only `radar_signals` and `radar_snapshots` with RLS. Default fresh scans retain one observation per mint, pool, rules version and UTC quarter hour. Stored evidence includes the criteria, metrics and score components. Pool reserve in USD is the liquidity measure. Source time is the oldest input fetch, not an exchange trade timestamp.
- The Node worker reads the same provider, pool and base mint at 1h, 4h, 6h, 24h and 7d. The 4h observation supplies the share card. Each window starts at its target and ends 15 minutes later, exclusive. Missing or mismatched prices are never used. Collection requires a running process and `DATABASE_URL`. Uninterrupted seven-day coverage remains unverified.
- `/reports` lists the latest 50 matching observations and counts across all recorded signals. `GET /api/reports` accepts `stage=all|strict|expanded`, optional `id`, UTC millisecond cutoff `at` and `format=json|csv`. `/reports/[id]?at=…` and `/api/reports/[id]/card?at=…` present the same cutoff for public sharing and X previews. Links do not publish posts. These are observations only. The separate sampled-price coverage gate stays in place.
- `/smart-money` compares followed addresses through `POST /api/smart-money/overlaps` with a Helius key. Only wallet-owned swap outputs or positive token balance changes during swaps qualify. The scan covers at most 300 transactions per verified seed, labels truncation and clears results when the user, period or follows change. Public profile identity remains unverified.
- Solana GET routes under `/api/cg` expose `pools/new`, `pools/trending` (pages 1–10), `pools/[address]/ohlcv` (hour or day, 1–168 candles), and `tokens/multi/[addresses]` (up to 90 comma-separated addresses, batches of 30). Uses configured CoinGecko Pro/Demo credentials or public GeckoTerminal. The server cache lasts four minutes for pools and two minutes for multi. Ordinary requests can return explicitly stale data for up to 30 minutes from fetch. `refresh=1` bypasses cached responses. HTTP responses use no-store. A 429 pauses the local provider bucket for 1–300 seconds, default 60, and returns remaining Retry-After. Temporary 502/503/504, connection reset and DNS retry errors get up to two retries with jittered exponential delays.
- `/analytics/discovery` builds a responsive iframe with the default or orange theme. `/embed/discovery` reads `/api/v1/analytics/discovery`, deduplicates mints, and shows source attribution, timestamps and partial scores.
- Phase 2 remains blocked. Launchpad Survival needs verified cohorts and issuance prices. Narrative Rotation needs category coverage and overlap rules. Holder Analytics needs verified holder and mint/freeze authority sources. AI, lifecycle, adoption and published research await validation. Google OAuth end-to-end remains unverified.

### Focused checks

Run `npm run build`, `npx tsc --noEmit`, `node tests/verify_route_inventory.mjs` and `npx tsx tests/verify_radar_limits.ts`. For `npx tsx tests/verify_radar_http.mjs`, set `TEST_DATABASE_URL` to a local PostgreSQL administrator connection with CREATEDB. Set `TEST_CHROME_PATH` to Chrome to include 390px and 1365px checks for Radar, report list and detail, Discovery builder, iframe and shared purchases. The suite starts its own HTTP server, creates a disposable database and uses isolated provider fixtures. It checks permissions against mutations, timing, deduplication, CSV, PNG and missing storage. Live provider checks are separate.

## 2026-12-13 — in-app event and trade checks

- The optional Chrome suite now checks the full alert and paper order forms with real prices against an isolated database. It verifies persistence after reload and covers cancellation of a pending order. No production test portfolios or alert rules are created.

## 2026-12-13 — hosted release

- Applied the [server role migration](../supabase/migrations/20261213113336_runtime_role.sql) on Supabase. All 21 tables use RLS. The server uses the Frankfurt transaction pooler and validates TLS with the Supabase CA. Production uses the empty hosted schema with no import of local records.
- Released the working tree directly to the existing Vercel project under its configured `apps/web` root. A subsequent deployment from a different Git revision can replace this release. Run `node tests/verify_deployed_app.mjs` for read-only production checks. The discovery of both login providers does not establish a Google session.

## 2026-12-13 — navigation and portfolio concurrency

- The monitoring tabs synchronize the URL fragment with the visible section. Selecting a token from Early Radar returns to Live Monitor. Chrome checks cover both history directions with a live positive signal on mobile and desktop.
- When first-time creation requests race, the existing portfolio is returned after rollback. Reset checks the current session inside the transaction and responds with HTTP 409 if another reset superseded the request. The schema is unchanged.

## 2026-12-13 — PostgreSQL, account data and monitoring

- The server uses PostgreSQL for all persistent state. Apply [the migration](../supabase/migrations/20261213013947_token_monitor.sql) before starting the app. The [storage guide](guides/POSTGRES.md) covers read-only SQLite import, local startup and transfer to an empty Supabase database. Local import and local PostgreSQL transfer passed. The hosted migration is applied. The production coverage query passed. Google consent and session verification remain pending.
- Guest token favorites merge in batches after authentication. Stock watchlists and alerts follow the account session. The browser tests cover account ownership and guest import.
- Pending orders rotate by check sequence. Analytics use actual closed trades for win rate, profit factor and holding time. Snapshot gaps can suppress drawdown and volatility. Annualized return remains unavailable.
- Auto refresh uses Helius SSE when the upstream subscription succeeds. A rejected or disconnected subscription switches to a labeled history check with a 10-second delay, signature deduplication and rate-limit backoff. The latest page may miss bursts of more than 100 transactions. See [verification evidence](../IMPLEMENTATION_STATUS.md).

## 2026-12-13 — coverage, provider checks and paper trading

- [Route inventory](ROUTES.md) maps pages and handlers to entry points in the production manifest. [Implementation status](../IMPLEMENTATION_STATUS.md) records provider limits and remaining acceptance work.
- The CoinGecko usage check returned 500 requests per minute and 500,000 monthly credits for this installation. Live Monitor continues using Helius subscriptions for complete transaction categories.
- Token pages request USD candles for the specified mint, with cache entries separated by mint and period. Comparison, public cards and widgets use availability flags to distinguish zero liquidity and volume from missing observations. Export includes source fetch times.
- The reports page checks the stored PostgreSQL price sample for 1, 7 or 30 days. It withholds descriptive statistics on insufficient coverage. Published research still requires validated methodology and historical data.
- Crypto and stock portfolios require an explicit creation action and starting balance. The local Google OAuth origin restriction prevents offering a callback outside the configured origin.
- Browser checks cover guest pages, dialog behavior, simulated 429 and 503 responses, empty radar retry, comparison and a signed wallet creating a crypto portfolio. Provider mock responses test presentation only. Live quote HTTP tests cover crypto market execution and cancellation.

## 2026-12-12 — approved plan in progress

The current feature-by-feature evidence and remaining dependencies are in [implementation status](../IMPLEMENTATION_STATUS.md). No plan stage is declared complete.

- `/api/token-info` uses CoinGecko/GeckoTerminal for complete metadata and falls back to Helius on partial or unavailable data; source and fetch time are returned. Wrapped SOL and BONK metadata were compared against Helius.
- Wallet trade/transfer cursor pagination and cache-origin timestamps were added. CoinGecko 429 cooldown and in-process request coalescing reduce duplicate requests.
- Account-owned favorites synchronize through PostgreSQL, with idempotent guest import. Stock lists and alert rules use session ownership or a random guest cookie; unidentified legacy shared-guest data is not migrated.
- `/alerts` saves price-above/below rules and displays events. A running server checks rules in bounded batches; the page also checks while open. Serverless background operation is not guaranteed, and external delivery is not configured.
- Helius first-page history uses a 10-second key-isolated cache, coalesces identical requests and observes a bounded rate-limit cooldown.
- CoinGecko token observations are stored with their fetch timestamp; `/api/v1/tokens/:mint/coverage` reports sample gaps without claiming continuous history.
- Official xStocks product pages are matched by exact mint and symbol against CoinGecko, then checked as initialized Solana token mints. If pagination fails, only the labeled first-page subset is used; other issuers remain uncovered.
- Portfolio quotes retain their actual fetch time; stale quotes are rejected. Unit prices use 12-decimal fixed-point USD, with compatibility for imported cent-only records and legacy cent fields omitted when materially inaccurate; trade totals and cash use integer cents. Pending-order fills and reservation release are atomic; the manual process API is restricted to the signed-in owner.
- Google credentials are configured per environment rather than committed; the production redirect is configured by the user, and end-to-end Google login has not been verified. See [setup](guides/GOOGLE_OAUTH.md).

## Demo Portfolio System

**Status:** Implemented core system; additional provider-dependent and advanced
features are explicitly limited below.

### Authentication

- Google OAuth through NextAuth.
- Solana wallet authentication by signed nonce/challenge.
- Internal user IDs are stored separately from Google subjects and Solana wallet addresses.
- Private endpoints require an authenticated user and portfolio ownership.
- Public pages remain accessible without authentication.

**Required environment variables**

- `NEXTAUTH_SECRET`
- `NEXTAUTH_URL`
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`

Google sign-in requires valid Google credentials. If set, `GOOGLE_OAUTH_ORIGIN` must match the origin of `NEXTAUTH_URL`.
Solana wallet sign-in works without a third-party auth provider.

### Routes

- `/portfolios`
- `/portfolios/stocks`
- `/portfolios/crypto`
- `/portfolios/stocks/history`
- `/portfolios/crypto/history`
- `/portfolios/stocks/analytics`
- `/portfolios/crypto/analytics`

All portfolio pages display explicit `DEMO / PAPER TRADING` labels.

### Backend APIs

- `GET /api/demo-portfolios`
- `POST /api/demo-portfolios`
- `GET /api/demo-portfolios/:id`
- `GET /api/demo-portfolios/:id/positions`
- `GET /api/demo-portfolios/:id/orders`
- `POST /api/demo-portfolios/:id/orders`
- `POST /api/demo-portfolios/:id/orders/:orderId/cancel`
- `POST /api/demo-portfolios/:id/quote`
- `GET /api/demo-portfolios/:id/trades`
- `GET /api/demo-portfolios/:id/analytics`
- `GET /api/demo-portfolios/:id/history`
- `GET /api/demo-portfolios/:id/events`
- `GET /api/demo-portfolios/:id/export`
- `POST /api/demo-portfolios/:id/reset`
- `POST /api/demo-portfolios/process-orders`

### Portfolio accounting

- Two independent portfolio types: `stocks` and `crypto`.
- Default virtual capital is $100,000.
- Supported initialization presets are $1,000, $5,000, $10,000, $25,000,
  $50,000, $100,000 and $1,000,000.
- Virtual USD balances are stored as integer cents.
- Token quantities are stored as fixed eight-decimal units.
- Initial release uses weighted-average cost basis.
- Purchase fees increase cost basis.
- Sale fees reduce proceeds.
- The append-only ledger records funding, purchases and sales.
- Realized PnL is calculated from net sale proceeds minus allocated cost basis.
- Unrealized PnL is position market value minus remaining cost basis.

### Market execution

- Market buys and sells execute through the shared server-side engine.
- A trade quote includes source and timestamp.
- Stale or unavailable quotes reject execution.
- Buy/sell operations are idempotent by portfolio and idempotency key.
- The engine validates user ownership, portfolio status, asset eligibility,
  quantity, virtual cash, existing positions and reservation limits.
- No private keys, wallet transaction signatures, real USDC, SOL transfer,
  leverage, margin or short selling are used.

### Supported order types

- Market orders.
- Limit buy/sell orders.
- Stop-loss sell orders.
- Take-profit sell orders.
- Cancelled pending orders release virtual reservations.
- Expired pending orders release reservations.
- Pending orders are processed by the server-side worker and process API.

### Stock portfolio

- Uses the existing verified Tokenized Stocks registry.
- Assets are identified by canonical Solana mint address.
- Stock discovery, issuer data and GeckoTerminal pool links are reused.
- Traditional reference prices and premium/discount remain unavailable until a
  licensed or verified provider is configured.

### Crypto portfolio

- Uses existing Solana token discovery and market quote services.
- Verified tokenized stock/ETF mints are excluded from crypto trading.
- Unavailable or stale quotes are rejected. Liquidity thresholds are not yet enforced for every order path.

### Persistence

PostgreSQL uses the private `token_monitor` schema. See [local setup and Supabase transfer](guides/POSTGRES.md).

Tables include authenticated users, nonce challenges, portfolios, sessions,
balances, positions, orders, trades, append-only ledger entries, snapshots,
settings, alerts and activity events.

## Existing modules

### CoinGecko Solana wallet profile

**Status:** Implemented API integration; provider-plan availability is
explicitly reported.

User-facing route:

- `Wallet & Token Radar` — public wallet address, connected wallet or demo
  wallet in the wallet mode.

UI views:

- Liquidity Overview
- Balances
- Trades
- Transfers
- PnL

Backend route:

- `POST /api/cg/wallet-profile`

Provider endpoints:

- `GET /onchain/wallets/{address}/balances?networks=solana`
- `GET /onchain/networks/solana/wallets/{address}/trades`
- `GET /onchain/networks/solana/wallets/{address}/transfers`
- `GET /onchain/wallets/{address}/pnl?networks=solana`

Data behavior:

- Balances use USD value, full-precision balance fallback and 10-second refresh
  cadence.
- Trades and transfers use no cache and cursor pagination; balances and PnL support page-based loading.
- PnL provides total/per-token realized and unrealized profit and loss,
  average execution prices and buy/sell counts.
- Native SOL transfers are not included by the documented transfer endpoint.
- Every endpoint independently reports unavailable, plan, authentication or
  rate-limit states.
- This functionality is available only with a CoinGecko API plan that includes
  wallet endpoints (Analyst or higher according to provider plan metadata).

### UI/UX specification

- Canonical interface specification:
  [UI_UX_SPECIFICATION.md](UI_UX_SPECIFICATION.md).
- Covers application shell, navigation, visual system, responsive behavior,
  accessibility, data states and provider-unavailable states.

### Tokenized Stocks

- `/stocks`
- `/stocks/[mintAddress]`
- `/stocks/new`
- `/stocks/issuers`
- `/stocks/issuers/[slug]`
- `/stocks/analytics`
- `/stocks/compare`

Data sources: official xStocks registry, CoinGecko/GeckoTerminal, Solana RPC.

See [TOKENIZED_STOCKS.md](guides/TOKENIZED_STOCKS.md).

### Smart Money / KOL Wallet Tracker

- Integrated Smart Money tab in the main application shell.

See [SMART_MONEY.md](guides/SMART_MONEY.md).

## Verified validation completed

- Homepage feature grid links to live monitor, early radar, wallet radar,
  Smart Money, market analytics, tokenized stocks, demo portfolios,
  watchlists, stock comparison, new listings, issuers and stock analytics.
- Tokenized Stocks overview includes live KPI cards, Top-10 market-cap ranking,
  searchable/sortable table data and local logo fallback/proxy endpoints.
- TypeScript project check passes.
- Wallet nonce/challenge and signature authentication was exercised with a
  generated Solana keypair.
- Authenticated users can initialize independent stock and crypto portfolios.
- Authenticated private portfolio APIs reject unauthenticated access.
- Buy and sell market trades were exercised with real CoinGecko/GeckoTerminal
  price paths and persistent PostgreSQL ledger/trades.
- Position quantity, cost basis and realized PnL were checked.
- Limit order creation and cancellation were exercised.
- Server order processor route and worker are present.
- Portfolio reset and export APIs are present. Favorites use the separate /api/watchlist endpoint.

## Explicit unresolved dependencies

- Google OAuth requires environment credentials and a matching callback; production login remains unverified.
- Licensed traditional stock reference prices are not configured.
- Traditional benchmark providers and benchmark history are unavailable.
- Corporate-action and token redenomination providers are unavailable.
- Holder concentration and authoritative mint/freeze authority feeds require
  additional provider-specific verification.
- Cross-device account synchronization is implemented through server sessions,
  but Google provider setup is environment-dependent.
- Optional copy-trading strategies, public portfolio sharing and leaderboards
  are not core release features.

## Future feature additions

When adding a future feature:

1. Implement the behavior and tests.
2. Update this file in the same change.
3. Add routes/APIs to the appropriate section.
4. Add provider/data-source attribution.
5. Add database/schema changes.
6. Change status only after verification.
7. Record unresolved external dependencies explicitly.
