# Application routes

This inventory checks App Router entry points against the production build. HTTP methods are declared handlers. An entry confirms routing only. See [implementation status](../IMPLEMENTATION_STATUS.md) for tested behavior and dependencies, and [public API](guides/PUBLIC_API.md) for the versioned contract.

Run `node tests/verify_route_inventory.mjs` after building. Append `--write` to regenerate this file after route changes.

| Route | Methods | Entry point |
|---|---|---|
| `/account` | GET | [source](../app/account/page.tsx) |
| `/account/settings` | GET | [source](../app/account/settings/page.tsx) |
| `/alerts` | GET | [source](../app/alerts/page.tsx) |
| `/analytics/discovery` | GET | [source](../app/analytics/discovery/page.tsx) |
| `/analytics/events` | GET | [source](../app/analytics/events/page.tsx) |
| `/analytics/launchpads` | GET | [source](../app/analytics/launchpads/page.tsx) |
| `/analytics/lifecycle` | GET | [source](../app/analytics/lifecycle/page.tsx) |
| `/analytics/narratives` | GET | [source](../app/analytics/narratives/page.tsx) |
| `/analytics` | GET | [source](../app/analytics/page.tsx) |
| `/analytics/research` | GET | [source](../app/analytics/research/page.tsx) |
| `/analytics/stocks/adoption` | GET | [source](../app/analytics/stocks/adoption/page.tsx) |
| `/analytics/stocks/after-hours` | GET | [source](../app/analytics/stocks/after-hours/page.tsx) |
| `/analytics/stocks/divergence` | GET | [source](../app/analytics/stocks/divergence/page.tsx) |
| `/analytics/stocks` | GET | [source](../app/analytics/stocks/page.tsx) |
| `/analytics/stocks/tradfi-defi` | GET | [source](../app/analytics/stocks/tradfi-defi/page.tsx) |
| `/api/account/profile` | GET, PATCH | [source](../app/api/account/profile/route.ts) |
| `/api/analytics/discovery` | GET | [source](../app/api/analytics/discovery/route.ts) |
| `/api/auth/[...nextauth]` | GET, POST | [source](../app/api/auth/[...nextauth]/route.ts) |
| `/api/auth/wallet-challenge` | POST | [source](../app/api/auth/wallet-challenge/route.ts) |
| `/api/billing` | GET, POST | [source](../app/api/billing/route.ts) |
| `/api/cg/early-radar` | GET | [source](../app/api/cg/early-radar/route.ts) |
| `/api/cg/pools/[address]/ohlcv` | GET | [source](../app/api/cg/pools/[address]/ohlcv/route.ts) |
| `/api/cg/pools/new` | GET | [source](../app/api/cg/pools/new/route.ts) |
| `/api/cg/pools/trending` | GET | [source](../app/api/cg/pools/trending/route.ts) |
| `/api/cg/token-audit` | POST | [source](../app/api/cg/token-audit/route.ts) |
| `/api/cg/token-intelligence/[mint]` | GET | [source](../app/api/cg/token-intelligence/[mint]/route.ts) |
| `/api/cg/tokens/multi/[addresses]` | GET | [source](../app/api/cg/tokens/multi/[addresses]/route.ts) |
| `/api/cg/wallet-audit` | POST | [source](../app/api/cg/wallet-audit/route.ts) |
| `/api/cg/wallet-profile` | POST | [source](../app/api/cg/wallet-profile/route.ts) |
| `/api/demo-portfolios/[id]/analytics` | GET | [source](../app/api/demo-portfolios/[id]/analytics/route.ts) |
| `/api/demo-portfolios/[id]/events` | GET | [source](../app/api/demo-portfolios/[id]/events/route.ts) |
| `/api/demo-portfolios/[id]/export` | GET | [source](../app/api/demo-portfolios/[id]/export/route.ts) |
| `/api/demo-portfolios/[id]/history` | GET | [source](../app/api/demo-portfolios/[id]/history/route.ts) |
| `/api/demo-portfolios/[id]/import` | POST | [source](../app/api/demo-portfolios/[id]/import/route.ts) |
| `/api/demo-portfolios/[id]/orders/[orderId]/cancel` | POST | [source](../app/api/demo-portfolios/[id]/orders/[orderId]/cancel/route.ts) |
| `/api/demo-portfolios/[id]/orders` | GET, POST | [source](../app/api/demo-portfolios/[id]/orders/route.ts) |
| `/api/demo-portfolios/[id]/positions` | GET | [source](../app/api/demo-portfolios/[id]/positions/route.ts) |
| `/api/demo-portfolios/[id]/quote` | POST | [source](../app/api/demo-portfolios/[id]/quote/route.ts) |
| `/api/demo-portfolios/[id]/reset` | POST | [source](../app/api/demo-portfolios/[id]/reset/route.ts) |
| `/api/demo-portfolios/[id]` | GET | [source](../app/api/demo-portfolios/[id]/route.ts) |
| `/api/demo-portfolios/[id]/trades` | GET | [source](../app/api/demo-portfolios/[id]/trades/route.ts) |
| `/api/demo-portfolios/process-orders` | POST | [source](../app/api/demo-portfolios/process-orders/route.ts) |
| `/api/demo-portfolios` | GET, POST | [source](../app/api/demo-portfolios/route.ts) |
| `/api/helius-key` | DELETE, GET, POST | [source](../app/api/helius-key/route.ts) |
| `/api/markets` | GET | [source](../app/api/markets/route.ts) |
| `/api/portfolios/tracker` | POST | [source](../app/api/portfolios/tracker/route.ts) |
| `/api/reports/[id]/card` | GET | [source](../app/api/reports/[id]/card/route.tsx) |
| `/api/reports` | GET | [source](../app/api/reports/route.ts) |
| `/api/smart-money/follows` | GET, PUT | [source](../app/api/smart-money/follows/route.ts) |
| `/api/smart-money/overlaps` | POST | [source](../app/api/smart-money/overlaps/route.ts) |
| `/api/smart-money/token-labels` | GET | [source](../app/api/smart-money/token-labels/route.ts) |
| `/api/smart-money/wallets/[address]/activity` | GET | [source](../app/api/smart-money/wallets/[address]/activity/route.ts) |
| `/api/smart-money/wallets/[address]/metrics` | GET | [source](../app/api/smart-money/wallets/[address]/metrics/route.ts) |
| `/api/smart-money/wallets` | GET | [source](../app/api/smart-money/wallets/route.ts) |
| `/api/stocks/[mint]` | GET | [source](../app/api/stocks/[mint]/route.ts) |
| `/api/stocks/[mint]/smart-money` | GET | [source](../app/api/stocks/[mint]/smart-money/route.ts) |
| `/api/stocks/alerts/evaluate` | POST | [source](../app/api/stocks/alerts/evaluate/route.ts) |
| `/api/stocks/alerts` | DELETE, GET, POST | [source](../app/api/stocks/alerts/route.ts) |
| `/api/stocks/analytics` | GET | [source](../app/api/stocks/analytics/route.ts) |
| `/api/stocks/compare` | GET | [source](../app/api/stocks/compare/route.ts) |
| `/api/stocks/issuers` | GET | [source](../app/api/stocks/issuers/route.ts) |
| `/api/stocks/logo/[ticker]` | GET | [source](../app/api/stocks/logo/[ticker]/route.ts) |
| `/api/stocks/new` | GET | [source](../app/api/stocks/new/route.ts) |
| `/api/stocks/overview` | GET | [source](../app/api/stocks/overview/route.ts) |
| `/api/stocks` | GET | [source](../app/api/stocks/route.ts) |
| `/api/stocks/watchlist` | DELETE, GET, POST | [source](../app/api/stocks/watchlist/route.ts) |
| `/api/stream` | GET | [source](../app/api/stream/route.ts) |
| `/api/token-info` | GET | [source](../app/api/token-info/route.ts) |
| `/api/transactions` | POST | [source](../app/api/transactions/route.ts) |
| `/api/v1/analytics/discovery` | GET | [source](../app/api/v1/analytics/discovery/route.ts) |
| `/api/v1/analytics/events` | GET | [source](../app/api/v1/analytics/events/route.ts) |
| `/api/v1/tokens/[mint]/coverage` | GET | [source](../app/api/v1/tokens/[mint]/coverage/route.ts) |
| `/api/v1/tokens/[mint]/export` | GET | [source](../app/api/v1/tokens/[mint]/export/route.ts) |
| `/api/v1/tokens/[mint]` | GET | [source](../app/api/v1/tokens/[mint]/route.ts) |
| `/api/watchlist` | DELETE, GET, POST | [source](../app/api/watchlist/route.ts) |
| `/api/webhook` | POST | [source](../app/api/webhook/route.ts) |
| `/compare` | GET | [source](../app/compare/page.tsx) |
| `/early-radar` | GET | [source](../app/early-radar/page.tsx) |
| `/embed/discovery` | GET | [source](../app/embed/discovery/page.tsx) |
| `/embed/token/[mint]` | GET | [source](../app/embed/token/[mint]/page.tsx) |
| `/guides/[slug]` | GET | [source](../app/guides/[slug]/page.tsx) |
| `/guides` | GET | [source](../app/guides/page.tsx) |
| `/markets/[coin]` | GET | [source](../app/markets/[coin]/page.tsx) |
| `/monitor` | GET | [source](../app/monitor/page.tsx) |
| `/` | GET | [source](../app/page.tsx) |
| `/portfolios/[type]/analytics` | GET | [source](../app/portfolios/[type]/analytics/page.tsx) |
| `/portfolios/[type]/history` | GET | [source](../app/portfolios/[type]/history/page.tsx) |
| `/portfolios/crypto` | GET | [source](../app/portfolios/crypto/page.tsx) |
| `/portfolios` | GET | [source](../app/portfolios/page.tsx) |
| `/portfolios/stocks` | GET | [source](../app/portfolios/stocks/page.tsx) |
| `/portfolios/tracker` | GET | [source](../app/portfolios/tracker/page.tsx) |
| `/pricing` | GET | [source](../app/pricing/page.tsx) |
| `/reports/[id]` | GET | [source](../app/reports/[id]/page.tsx) |
| `/reports` | GET | [source](../app/reports/page.tsx) |
| `/robots.txt` | GET | [source](../app/robots.ts) |
| `/share/token/[mint]/opengraph-image` | GET | [source](../app/share/token/[mint]/opengraph-image.tsx) |
| `/share/token/[mint]` | GET | [source](../app/share/token/[mint]/page.tsx) |
| `/sitemap.xml` | GET | [source](../app/sitemap.ts) |
| `/smart-money` | GET | [source](../app/smart-money/page.tsx) |
| `/social-card` | GET | [source](../app/social-card/route.ts) |
| `/stocks/[mintAddress]` | GET | [source](../app/stocks/[mintAddress]/page.tsx) |
| `/stocks/analytics` | GET | [source](../app/stocks/analytics/page.tsx) |
| `/stocks/compare` | GET | [source](../app/stocks/compare/page.tsx) |
| `/stocks/issuers/[slug]` | GET | [source](../app/stocks/issuers/[slug]/page.tsx) |
| `/stocks/issuers` | GET | [source](../app/stocks/issuers/page.tsx) |
| `/stocks/new` | GET | [source](../app/stocks/new/page.tsx) |
| `/stocks` | GET | [source](../app/stocks/page.tsx) |
| `/tmr` | GET | [source](../app/tmr/page.tsx) |
| `/tokens/[mint]` | GET | [source](../app/tokens/[mint]/page.tsx) |
| `/watchlist` | GET | [source](../app/watchlist/page.tsx) |
