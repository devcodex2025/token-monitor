# Token Monitor ([$TMR](https://bags.fm/AUJgYtx8hif6tWxd79hGdwiitKMxsVRrSpz8hT4uBAGS))

Token Monitor is a Solana market analytics and smart money wallet tracker. Research new and trending DEX pools, check wallet swaps and holdings, and explore tokenized stocks with CoinGecko and Helius data.

[![Long Tail 2026 participant](https://img.shields.io/badge/Long%20Tail%202026-Participant-8B5CF6?style=flat-square)](https://superteam.fun/earn/listing/long-tail-analytics-data-and-media-with-coingecko-data)
[![Powered by CoinGecko API](https://img.shields.io/badge/Powered%20by-CoinGecko%20API-4B8E17?style=flat-square)](https://www.coingecko.com/en/api)
[![Built on Solana](https://img.shields.io/badge/Built%20on-Solana-9945FF?style=flat-square&logo=solana&logoColor=white)](https://solana.com/)
[![Next.js](https://img.shields.io/badge/Next.js-000000?style=flat-square&logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Helius](https://img.shields.io/badge/Transactions-Helius-FF6B00?style=flat-square)](https://www.helius.dev/)
[![Vercel](https://img.shields.io/badge/Hosted%20on-Vercel-black?style=flat-square&logo=vercel)](https://token-monitor-2.vercel.app/)
[![GitHub stars](https://img.shields.io/github/stars/devcodex2025/token-monitor?style=flat-square&logo=github)](https://github.com/devcodex2025/token-monitor/stargazers)
[![GitHub forks](https://img.shields.io/github/forks/devcodex2025/token-monitor?style=flat-square&logo=github)](https://github.com/devcodex2025/token-monitor/forks)

[Open the live app](https://token-monitor-2.vercel.app/) · [Quick start](#quick-start) · [Design and component map](design.me) · [Long Tail hackathon track](https://superteam.fun/earn/listing/long-tail-analytics-data-and-media-with-coingecko-data)

## Green and Orange themes

Use the switch in the top bar to move between two color palettes. The page crossfades as the thumb slides past a nearly black strip. The app remembers the selected palette between visits and respects your browser's reduced-motion preference.

Use **Start animation** in the footer to set the waves in motion and toss the $TMR coin. **Stop animation** pauses both. Motion is paused by default.

| Green | Orange |
| --- | --- |
| ![Token Monitor dashboard in the Green theme](docs/screenshots/dashboard-green.jpg) | ![Token Monitor dashboard in the Orange theme](docs/screenshots/dashboard-orange.jpg) |

![Token Discovery in the Orange theme, showing Solana pools, liquidity, volume, and heuristic signal scores](docs/screenshots/token-discovery.jpg)

*Local screenshots captured on 20 December 2026. Prices and onchain data are snapshots from [CoinGecko API](https://www.coingecko.com/en/api) and [GeckoTerminal](https://www.geckoterminal.com/).*

## Features

| Workspace | What you can do |
| --- | --- |
| Market Overview and Token Discovery | Browse new and trending Solana pools and compare observed pool age, liquidity, 24-hour volume, and rule-based events. |
| Early Radar | Inspect pools for buy pressure, volume acceleration, price drift, and liquidity. Scores are heuristics calculated from sampled pools. |
| Token Intelligence | Open a token by mint, inspect pool OHLCV and liquidity, or compare tokens side by side. |
| Live Monitor and Wallet Radar | Follow a token's transactions, inspect Solana wallet balances, and view supported wallet activity. |
| Solana Smart Money | See recent swap directions and wallet holdings. Sign in to save followed wallets to your account. [Methodology](docs/guides/SMART_MONEY.md) |
| Tokenized Stocks | Explore prices and trading volume for verified xStocks on Solana. |
| Watchlist, alerts, and portfolios | Follow assets, set in-app price alerts, and simulate orders with paper portfolios. |

Wallet Radar offers a built-in demo wallet and accepts Solana mints for read-only research. Live Monitor also has a separate terminal interface via `npm run cli`.

## App walkthrough

[Watch the original Token Monitor walkthrough](https://github.com/user-attachments/assets/bd51ed6c-223d-44bd-9038-f9a1b818582a) · [See the earlier dashboard](public/Token_Monitor_preview.png)

## Long Tail 2026 hackathon

Token Monitor is participating in the [Analytics, Data & Media with CoinGecko Data track](https://superteam.fun/earn/listing/long-tail-analytics-data-and-media-with-coingecko-data) of [Long Tail, a Solana hackathon by CoinGecko API and Superteam](https://superteam.fun/earn/hackathon/long-tail).

Starting 1 December 2026, we added a research workflow to the existing transaction tracker. Token Discovery and Early Radar surface Solana pools and explain the conditions behind each signal. From there, token detail pages show pool candles, liquidity, and activity. The December work also added verified xStocks views and a CoinGecko-backed Solana wallet profile. [Development changelog](docs/CHANGELOG.md)

### How CoinGecko API is used

- **Market data** powers the dashboard's quotes and charts, plus market prices and volume for supported tokenized stocks.
- **Solana onchain data** powers pool discovery, token detail pages, and Early Radar. The app reads new and trending pools, OHLCV candles, liquidity, and transaction breakdowns.
- **Wallet data** provides balances, swaps, transfers, and PnL on eligible plans. CoinGecko token transfer results omit native SOL transfers.

The server keeps API keys out of the browser. Public GeckoTerminal endpoints provide an onchain fallback when a CoinGecko key is absent. Available data and rate limits vary by provider and plan. [CoinGecko API docs](https://docs.coingecko.com/) · [Provider coverage](IMPLEMENTATION_STATUS.md)

### How Solana is used

Solana mint addresses connect pool discovery, token comparison, and live transaction monitoring. Solana RPC reads SPL and Token-2022 balances and verifies xStocks mint accounts against issuer and CoinGecko listings. The app uses Helius for transaction subscriptions and history, and users can connect a Solana wallet for sign-in. Public market research is accessible as a guest.

## Quick start

Use Node.js 22 and npm. Clone the repository, install dependencies, and copy the environment template.

```bash
git clone https://github.com/devcodex2025/token-monitor.git
cd token-monitor
npm install
cp .env.local.example .env.local
```

In PowerShell, use `Copy-Item .env.local.example .env.local` for the last command. Both [.env.example](.env.example) and [.env.local.example](.env.local.example) contain placeholders.

| Environment variable | What it enables |
| --- | --- |
| `COINGECKO_PRO_API_KEY` or `COINGECKO_DEMO_API_KEY` | Market and onchain data. A `COINGECKO_API_KEY` with `COINGECKO_API_PLAN=pro` or `demo` also works. Keep one key configuration and remove unused placeholders. |
| `HELIUS_API_KEY` | Live Monitor and Helius transaction history. |
| `SOLANA_RPC_URL` | Optional custom RPC endpoint for server-side Solana queries. |
| `DATABASE_URL` | PostgreSQL for persistent accounts, favorites, alerts, and paper portfolios. |
| `NEXTAUTH_URL` and `NEXTAUTH_SECRET` | Wallet sign-in and sessions. For local development use `http://localhost:3000` and a generated secret. |
| `NEXT_PUBLIC_GA_MEASUREMENT_ID` | Optional GA4 page views for public routes. [Google Analytics setup](docs/guides/GOOGLE_ANALYTICS.md) |

On Linux, run `bash scripts/local-postgres.sh start` and copy the printed `DATABASE_URL` into `.env.local`. For an existing PostgreSQL installation or another OS, follow the [database and migration guide](docs/guides/POSTGRES.md). Google sign-in is optional. [Google OAuth setup](docs/guides/GOOGLE_OAUTH.md)

```bash
npm run dev
```

Open [localhost:3000](http://localhost:3000/). Store provider keys and database credentials in `.env.local` or deployment secrets.

## Routes and data coverage

- `/` shows crypto and tokenized stock markets. `/monitor` opens Live Monitor and wallet tools. If Helius subscriptions are unavailable, Auto refresh polls the latest 100 raw transactions every 10 seconds after each response. Busy periods can have gaps.
- `/analytics`, `/analytics/discovery`, `/analytics/events`, and `/early-radar` cover market research and pool signals. `/tokens/:mint` and `/compare` support token-level research.
- `/smart-money` shows recent swaps and portfolio holdings for public-label Solana wallets. Public research is available to guests. Following and unfollowing require an account.
- `/stocks` covers verified xStocks market data. If issuer pagination fails, the app labels the first-page subset. Traditional equity reference prices are unavailable.
- `/watchlist`, `/account`, `/alerts`, and `/portfolios` cover personal features. Alert delivery is in-app and background checks depend on a running server. Paper portfolios simulate trades with virtual funds.

### Import a demo portfolio allocation

In a Premium demo portfolio, open **JSON batch import** and set the USD budget. The default is $1,000, funded from the portfolio's available virtual cash. Download a [stock example](public/examples/demo-stocks-example.json) or [crypto example](public/examples/demo-crypto-example.json), then add one or more JSON files. Each row uses the asset's Solana token address in `mint` and a positive percentage in `weight`. For stocks, the mint must belong to a verified tokenized stock in the catalogue. A weight of `"12.5"` allocates 12.5%. You can import up to 50 assets in total. The combined weights can be at most 100%, and each asset can appear only once.

**Review allocation** checks available assets and fresh USD market prices. The allocated amount is budget × weight ÷ 100. The estimated quantity is that amount ÷ the USD price, rounded down to eight decimal places. Select **Import into demo portfolio** to execute simulated buys at the previewed prices while they are fresh. When the import completes, select **View holdings** to see the positions. Weighted imports have zero simulated fees and slippage. Cash settles in cents, so rounding can leave a small unallocated balance. Existing holdings and quantity-based API clients remain supported.

Quote freshness uses the provider's per-token price update time or the last trade time from the CoinGecko Onchain fallback. Demo execution requires a verified USD quote less than 60 seconds old.

If rows fail validation or lack fresh quotes, review the available rows and the reason each other row was skipped. **Import available positions** preserves their original weights and leaves the unused budget in cash.

The weighted import API uses `POST /api/demo-portfolios/{id}/import` for both steps. Send `{ action: "preview", sessionId, budgetUsd, items }` with the combined rows. Set `allowPartial: true` to review eligible rows alongside per-row errors, including when the allocation is below 100%. Then send `{ action: "confirm", sessionId, previewToken }` with the returned token. A preview with no eligible rows has no confirmation token. The legacy request shape remains `{ sessionId, items }` with quantity-based rows.
- `/api/v1/tokens/:mint/coverage` returns the timestamps and coverage of observed price samples.
- `/share/token/:mint` provides a share page with a social preview and links to JSON and CSV exports. `/embed/discovery` and `/embed/token/:mint` serve iframe widgets.
- `/api/v1/analytics/discovery`, `/api/v1/analytics/events`, and `/api/v1/tokens/:mint` provide versioned read-only access. Older discovery and token intelligence handlers are listed in the route inventory.
- `/analytics/stocks/divergence` and `/analytics/stocks/after-hours` explain the methodology and display reference-feed availability.

[Route inventory](docs/ROUTES.md) · [Public API guide](docs/guides/PUBLIC_API.md) · [Implementation status](IMPLEMENTATION_STATUS.md) · [Feature registry](docs/FEATURES_AND_CHANGELOG.md) · [UI/UX specification](docs/UI_UX_SPECIFICATION.md)

### Analytics CLI

Print current Solana pool candidates as JSON using the same discovery logic as the web app.

```bash
npm run analytics -- discovery --json
npm run analytics -- discovery --json --min-liquidity 25000 --max-liquidity 300000
```

See the [public API guide](docs/guides/PUBLIC_API.md#embeddable-widgets) for an iframe example and the coverage fields to publish with snapshots.

## Architecture

| Layer | Stack and responsibilities |
| --- | --- |
| Web dashboard | Next.js App Router, TypeScript, Tailwind CSS, and Bklit for selected charts and loading states |
| Live transaction monitor | Helius WebSocket feeds server-sent events to the browser. Helius Enhanced Transactions supplies historical pages and the polling fallback. |
| Research APIs | Server-side CoinGecko, GeckoTerminal, and Solana RPC requests with caching and explicit provider coverage |
| Accounts | NextAuth and PostgreSQL store follows, watchlists, price alerts, and paper portfolios. Public research is available to guests. |

The transaction parser uses the observed quote asset when it can identify SOL, wrapped SOL, USDC, or USDT. Live Monitor displays the quote denomination alongside the amount. [Provider and coverage details](IMPLEMENTATION_STATUS.md)

## Community and contributions

[Explore $TMR on Bags](https://bags.fm/AUJgYtx8hif6tWxd79hGdwiitKMxsVRrSpz8hT4uBAGS) · [Report a bug or suggest an improvement](https://github.com/devcodex2025/token-monitor/issues)

For data issues, include the affected route, public mint or transaction signature, visible provider, and approximate UTC time. For UI issues, include the selected palette and viewport size.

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
npx tsx tests/verify_portfolio_import.ts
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
npx tsx tests/verify_portfolio_import_http.mjs
```

The allocation import HTTP check starts an isolated server from the production build and uses deterministic market fixtures. Set `TEST_CHROME_PATH` to a Chrome or Chromium executable to also run the browser import flow.

The HTTP and browser checks in `tests/verify_http_sessions.ts` and `tests/verify_browser_cdp.mjs` require a running isolated local server (and Chrome with a debugging port for the latter). The default test server listens on 127.0.0.1 port 3100. Use an isolated Chrome profile on port 9224. Live-provider checks use real API quota.

- `TEST_LIVE_QUOTES=1` enables real quotes for the HTTP paper-trading checks.
- `TEST_PAPER_UI=1` tests creating an in-app alert, its saved event, a paper purchase, sale and limit cancellation in Chrome. Use only with an isolated local app database.
- `TEST_LIVE_MONITOR=1` exercises polling and wallet tabs in Chrome. It expects a Helius key with history access and a rejected transaction subscription.
- `TEST_LIVE_RADAR=1` exercises a positive signal, browser navigation and token selection. It requires at least one current qualifying pool.

Run `node tests/verify_deployed_app.mjs` for read-only checks against the public site. Set `TEST_PUBLIC_ORIGIN` to target a different deployment with Google configured.
