# Token Monitor UI/UX Specification

**Document version:** 2.0
**Last updated:** 2026-12-13
**Status:** Implementation specification

This document describes the current UI/UX contract for the Token Monitor
application. It is the source of truth for layout, navigation, interaction,
responsive behavior, data states, visual styling and accessibility. When a
screen or provider is partially implemented, this document records that
limitation explicitly.

## 1. Product goals

- Present real-time and analytical Solana market information in a compact
  dark-fintech interface.
- Keep public analytics usable without authentication.
- Make provider gaps and unavailable data visible instead of fabricated.
- Support desktop and mobile workflows with a consistent sidebar/header shell.
- Preserve the user's last transaction filters and recent token address locally.
- Provide direct paths to live monitoring, research, tokenized assets,
  portfolios and account tools.

## 2. Application shell

### Desktop

- Fixed left sidebar: 224 px wide.
- Main content offset: 224 px on large screens.
- Sticky top header: 68 px high.
- Page title is shown in the desktop header when supplied.
- Global search is centered in the header, with a maximum width of 576 px.
- Sign-in is the primary header action.
- Main background: `#070b12`.
- Sidebar background: `#0b111c`.
- Header background: `#0b111c`, with 95% opacity and backdrop blur.

### Mobile

- The sidebar is hidden below the `lg` breakpoint.
- The header retains the Token Monitor home link and Sign In action.
- Mobile-friendly vertical spacing and stacked controls are required.
- Tables must remain usable through horizontal scrolling or responsive card
  layouts.
- The global search may be omitted from the compact header, while route-level
  search remains available.

### Responsive breakpoints

The Tailwind breakpoints used by the application should be honored:

- Mobile: default, single-column-first layout.
- `md`: enable the desktop global search and wider row controls.
- `lg`: enable the fixed 224 px sidebar and offset content.
- `xl`: show an optional contextual page title in the header.

## 3. Navigation

### Live Monitor

- Dashboard / Live Monitor: `/`
- Early Radar: `/#early-radar`
- Wallet Radar: `/#wallet-radar`

### Crypto Analytics

- Market Overview: `/analytics`
- Token Discovery: `/analytics/discovery`
- Token Lifecycle: `/analytics/lifecycle`
- Launchpads: `/analytics/launchpads`
- Narratives: `/analytics/narratives`
- Market Events: `/analytics/events`

### Tokenized Assets

- Tokenized Stocks: `/stocks`
- New Listings: `/stocks/new`
- Issuers: `/stocks/issuers`
- Market Analytics: `/stocks/analytics`
- Compare Assets: `/stocks/compare`
- Watchlist: `/watchlist`
- Price Divergence: `/analytics/stocks/divergence`
- After-Hours: `/analytics/stocks/after-hours`
- Adoption: `/analytics/stocks/adoption`
- TradFi vs DeFi: `/analytics/stocks/tradfi-defi`

### Research

- Research Reports: `/analytics/research`
- Compare Tokens: `/compare`
- Reports: `/reports`

### Personal Account

- My Dashboard: `/account`
- Demo Portfolios: `/portfolios`
- Watchlists: `/watchlist`
- Alerts: `/alerts`
- Settings: `/account/settings`

Navigation items use an active blue dot and blue tinted active background.
Inactive items use muted slate text and may change to a lighter text plus
panel hover color.

## 4. Visual system

### Base palette

- Page background: `#070b12`
- Legacy terminal background: `#0a0e17`
- Panels: `#121826`
- Borders: `#1e293b`
- Primary text: `#e2e8f0`
- Muted text: `#64748b`
- Success/buy: `#10b981`
- Danger/sell: `#ef4444`
- Warning: `#f59e0b`
- Primary blue: `#1e6de5`
- Active/information blue: `#59a7ff`

### Typography

- Interface font: Inter, including Cyrillic subset support.
- Page titles and account values use semibold or bold weights.
- Labels and navigation use compact 9–12 px type with tracking where specified.
- Body content should use restrained 12–14 px type; avoid oversized marketing
  typography inside analytical screens.
- Numbers should remain tabular and visually dominant in KPI cards.

### Components

- Panels use dark surfaces, 1 px borders and moderate rounded corners.
- Primary actions use blue or terminal green depending on the module.
- Destructive actions use red.
- Secondary actions use panel backgrounds with borders.
- Disabled actions use opacity and `not-allowed` cursor.
- Focus states must be visible. Interactive controls use a green 2 px ring
  where the global CSS applies.
- Scrollbars use thin dark styling.
- Transaction rows animate from the right on insertion.

## 5. Live Monitor

The Live Monitor is the main application view and contains these modules:

- Live transaction monitor.
- Early Radar.
- Wallet and Token Radar.
- Smart Money tracker.
- Market intelligence.

### Token configuration

- Validate a Solana mint address before starting.
- Required fields: token mint address.
- A personal Helius API key is optional when a server key is configured.
- Persist the last token address in `localStorage`.
- Do not persist the Helius key in browser `localStorage`.
- A personal API key may be saved in an HttpOnly cookie, revealed or cleared by explicit user action.

### Monitoring states

- `disconnected`: no active stream.
- `connecting`: request or stream initialization in progress.
- `connected`: live stream established.
- `polling` means the subscription failed or timed out. Show the latest history fetch time, the 10-second delay and a warning that the 100-transaction window can miss bursts. The stop control cancels pending requests and timers.
- Show the retry delay when Helius rate-limits a history check. Resume automatically after the cooldown. Restart monitoring to request a new subscription.
- Loading state: disable conflicting actions and show progress feedback.
- Error state: show an actionable message in the monitoring panel.

### Transaction feed

- Each row identifies the transaction type and source.
- Buy/sell filtering is persisted in `localStorage`.
- DEX filtering is available for active DEX integrations.
- Loading more should append data rather than reset the current view.
- A reset or token change should clear stale rows and scan state.
- Transaction rows use type-specific left borders:
  - Buy: green.
  - Sell: red.
  - Remove LP: purple.
  - Claim: yellow.
  - Add LP: green.
  - Transfer: blue.

## 6. Early Radar

Early Radar presents discovery candidates and evaluated signal quality.

### Candidate information

- Accumulation score: 0–100.
- Buy pressure.
- Volume acceleration.
- 6-hour price drift.
- Liquidity and reserve in USD.
- 24-hour volume and market indicators.

### Required UI actions

- Open the token detail view.
- Monitor the token live.
- Audit the token or pool.
- Open GeckoTerminal where a valid pool URL exists.
- Open Jupiter swap action where supported.

### Data states

- Loading: bounded progress state.
- Empty strict-signal state: explain that no strict candidates were found.
- Evaluated candidates: show candidates that passed discovery or input
  enrichment even where strict acceptance thresholds were not met.
- Provider error: show provider, endpoint or dependency context.
- No fabricated score or fallback value may be presented as validated.

## 7. Wallet and Token Radar

### Entry states

- Connect a compatible Solana wallet.
- Continue in wallet-free demo mode.
- Audit a direct token mint address.
- Show unavailable wallet or provider states honestly.

### Wallet audit

- Display discovered nonzero fungible SPL and Token-2022 holdings and mint addresses in bounded pages; state that probable 1-of-1 NFTs are excluded and that deep pool enrichment is limited per page.
- Show liquidity health, migration/new-pool signals and 24-hour flow.
- Show high-slippage risk where the position is a meaningful share of reserves.
- Use `N/A` or unavailable states when a provider field is not verified.
- Keep a heuristic score labeled as heuristic until a statistically validated
  methodology exists.

### CoinGecko wallet profile

Wallet scans include five views:

- **Liquidity Overview** — existing SPL and Token-2022 holding/risk audit.
- **Balances** — Solana token holdings, full precision/raw balance fallback,
  USD price, 24-hour price change and matching USD value.
- **Trades** — recent Solana swaps with DEX, kind, USD volume, execution time
  and transaction hash.
- **Transfers** — incoming and outgoing token transfers with amount, direction,
  counterparties and transaction hash.
- **PnL** — total and per-token realized/unrealized PnL, average buy/sell
  prices, trade counts and total buy/sell USD.

The profile requests the Solana network explicitly and treats balances/PnL
and trades/transfers as separate provider calls. These endpoints are
provider-plan dependent. An unavailable endpoint must show its exact missing
dependency and must not block other wallet-profile views.

- Balances refresh at a 10-second server cache cadence.
- PnL uses a bounded server cache.
- Trades and transfers are requested without caching and use cursor pagination. Balances and PnL use page-based pagination.
- Native SOL is not included in the documented token-transfer endpoint and must
  remain an explicit limitation.

## 8. Analytics and discovery

### Discovery table

- Supports liquidity and search filtering.
- Search should accept token or pool names and valid mint addresses.
- Sortable KPI columns remain readable on narrow screens.
- Pagination or bounded result loading should prevent uncontrolled rendering.

### Token detail

- Header: symbol, name and canonical mint.
- Market summary: price, 24-hour volume and pool/liquidity values.
- 12-hour, 7-day and 30-day history selection where data exists.
- Cross-pool price divergence compared with the highest-liquidity pool.
- Market events and methodology are visibly attributed.
- Exact unavailable provider values remain unavailable rather than zero-filled.

### Market events

- Events should include timestamp, source and confidence or methodology.
- Current-sample heuristic events must not be presented as confirmed forecasts.
- Empty event states explain missing snapshots or provider coverage.

## 9. Tokenized assets

### Stock overview

- Verified-mapping and unavailable-feed states must be distinct.
- KPIs include available discovery data, market-cap ranking and coverage.
- The market table supports search and sorting.
- Mint logo loading should use fallback/proxy behavior with no broken-image UI.

### Asset detail

- Canonical mint address is visible.
- Issuer and listing information appear only when supported by verified data.
- Traditional reference price and premium/discount remain unavailable until a
  licensed provider is configured.

### Comparison

- Support a deliberate 2–4 asset comparison.
- Empty asset selectors must not generate fabricated results.
- Differences use clear labels and units.

### Sampled prices and public research

- The reports page lets users check stored price observations over 24 hours, 7 days or 30 days. Show source, sample count, observation times and the largest gap. Withhold summary statistics when the sample is truncated, has fewer than two distinct observation times or contains gaps over two hours.
- Token charts indicate received and expected candles. Charts display available closes chronologically, with partial coverage labeled. Each candle represents the requested token in USD.
- Shared token pages, widgets and comparisons distinguish zero volume and liquidity from missing provider fields. Show the time range of the underlying responses.

## 10. Demo portfolios

All demo portfolio screens use prominent `DEMO / PAPER TRADING` labeling.

### Supported views

- Portfolio selection and explicit creation with a chosen starting balance.
- Stock and crypto portfolio summary.
- Positions.
- Orders.
- History.
- Analytics.
- CSV export.
- Reset with confirmation.

### Trading interactions

- Market buy/sell actions require an explicit quantity, source-attributed quote and confirmation state. Unit prices support up to 12 decimal USD places; cash and PnL use integer cents.
- Limit, stop-loss and take-profit order forms show order type and condition.
- Pending orders cannot imply execution until the server accepts or processes
  them.
- Insufficient virtual cash or invalid quantities produce inline errors.
- Stale or unavailable quotes reject execution and explain the dependency.
- Reset actions require confirmation before persistent data is cleared.

## 11. Watchlists and account

### Watchlist

- Guest favorites are stored locally in the browser; authenticated favorites sync through PostgreSQL and guest favorites merge after sign-in.
- Tokenized stock watchlists use an account owner or a random browser session cookie. Legacy shared guest records are not automatically migrated.
- Asset removal and add actions provide immediate visual feedback.
- Empty states link to discovery or stock discovery.

### Price alerts

- `/alerts` defines price-above and price-below rules with cooldowns and shows saved in-app events with source and observation time.
- A continuously running server checks bounded rule batches; the page also checks while open. Serverless instances may not execute background work between requests. External delivery remains unavailable until separately configured.

### Account

- Public account features remain separated from provider-dependent sign-in.
- Google sign-in is shown only in its available state when real credentials are
  configured.
- Solana wallet sign-in uses nonce/challenge and signature authentication.
- Private portfolio actions require authenticated ownership.

## 12. Sign-in modal

- Keep modal focus inside the dialog.
- Provide Escape-to-close and a visible close control.
- Keep the backdrop accessible and prevent underlying control interaction.
- Provider states must be explicit:
  - Available.
  - Not configured.
  - Wallet rejected or disconnected.
- Do not claim successful authentication until server verification completes.

## 13. Loading, empty and error states

Every data-driven screen must implement all applicable states:

1. Initial loading.
2. Refresh/loading-more.
3. Successful populated state.
4. Empty state with a next action.
5. Provider unavailable.
6. Invalid input.
7. Authentication required.
8. Permission/ownership rejected.

Messages must name the missing dependency when known, such as API credentials,
liquidity data, stock reference feed or authenticated session. Generic
success-shaped fallback copy is prohibited.

## 14. Accessibility

- Use semantic `<nav>`, `<header>`, `<main>` and `<aside>` regions.
- Every button and link has a visible name.
- Icon-only actions require an accessible label.
- Form fields have labels or well-associated accessible descriptions.
- Keyboard focus uses a visible 2 px ring.
- Modals trap focus and restore it to the trigger on close.
- Data tables require headers and remain navigable.
- Status changes use text or an accessible live region when user feedback is
  required.
- Color cannot be the sole carrier of status or transaction meaning.
- Critical text should maintain sufficient contrast against dark surfaces.

## 15. Motion

- Use short transitions, approximately 150–300 ms.
- Avoid motion that delays critical task completion.
- Row slide-in is limited to new transaction data.
- Backdrops, modals and loading indicators should use predictable entrances.
- Respect reduced-motion preferences at the framework/CSS level for future
  animations.

## 16. Global search behavior

- Valid base58 Solana address patterns route to `/tokens/{mint}`.
- Non-address text routes to
  `/analytics/discovery?q={url-encoded-query}`.
- Empty search submits are ignored.
- Invalid address-like input is handled as text search rather than silently
  opening a fabricated token detail.

## 17. Non-negotiable content rules

- Do not fabricate prices, market caps, benchmarks or portfolio history.
- Do not present demo values as live executed trades.
- Do not present heuristic or rule-based market events as confirmed forecasts.
- Do not present an unavailable provider feed as a zero or successful result.
- Do not expose API keys in client bundles or public URLs.
- State all external provider dependencies in the relevant UI.

## 18. Related implementation documents

- [Feature registry and changelog](FEATURES_AND_CHANGELOG.md)
- [Changelog](CHANGELOG.md)
- [Implementation status](../IMPLEMENTATION_STATUS.md)
- [CoinGecko feature specification](coingecko-update/FEATURES.md)
- [Tokenized stocks guide](guides/TOKENIZED_STOCKS.md)
- [Smart Money guide](guides/SMART_MONEY.md)
