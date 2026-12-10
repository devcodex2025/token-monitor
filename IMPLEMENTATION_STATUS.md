# Long-Tail Hackathon Implementation Status

Branch: `hackathon/long-tail-2026`

## Baseline

- Existing live Solana monitor, Helius webhook/SSE paths, CLI, and wallet features are retained.
- Existing CoinGecko server routes and accumulation/wallet modules are reused.
- Public GeckoTerminal fallback is available for discovery and onchain pool data.
- No database or migrations are present in the repository.
- Production environment variables and deployment configuration are unchanged.

## Feature status

| ID | Feature | Status | Current evidence / blockers |
|---|---|---|---|
| F01 | Token Intelligence Dashboard | IN_PROGRESS | `/tokens/:mint` and `/api/cg/token-intelligence/:mint` provide verified 12h hourly and 7d/30d daily OHLCV; Helius trade feed and broader historical coverage remain |
| F02 | Token Discovery | DONE | `/analytics/discovery`, `/api/analytics/discovery`, and JSON CLI provide real deduplicated mint candidates, filters, source/timestamp metadata, and honest Unknown launchpad labels |
| F03 | Token Lifecycle Analytics | BLOCKED | Needs persistent, reproducible historical snapshots and deeper OHLCV retention; this repository has no database or snapshot store |
| F04 | Launchpad Survival Analytics | BLOCKED | Launchpad cohorts need a consistent launch timestamp, denominator, and 7d/30d backfill |
| F05 | Token Survival Probability | BLOCKED | Requires a historical outcome dataset and temporal validation before publishing probabilities |
| F06 | Smart Event Detection | IN_PROGRESS | `/analytics/events` and `/api/v1/analytics/events` expose tested rule-based current-sample events; historical events and Helius transaction event rules remain |
| F07 | Token Risk Score | IN_PROGRESS | Wallet Radar now displays a tested 0–100 heuristic attention score (liquidity/migration/new pool/distribution/position weights 45/25/15/10/5); a validated full F07 methodology remains |
| F08 | Whale Intelligence | BLOCKED | Requires verified holder/owner snapshots and linked public transaction history; neither data pipeline is configured |
| F09 | Holder Distribution Analytics | BLOCKED | Requires validated holder distribution snapshots and known coverage; no such snapshot source is configured |
| F10 | Liquidity Intelligence | IN_PROGRESS | Pool reserve/liquidity and migration data exist in token/wallet audit |
| F11 | Cross-DEX Analytics | DONE | Token detail compares USD prices across pools and reports divergence versus the highest-liquidity pool; calculation is covered by unit tests |
| F12 | Narrative Rotation Tracker | BLOCKED | Needs an agreed and validated narrative taxonomy and token-to-category mapping |
| F13 | Solana Market Intelligence | IN_PROGRESS | `/analytics` provides a covered-sample landing shell and live discovery KPIs |
| F14 | Historical Pattern Analysis | BLOCKED | Requires persistent cohort snapshots and an agreed statistical methodology |
| F15 | Token Comparison | DONE | `/compare` compares 2–4 valid mints using live token metrics and emits a shareable query URL |
| F16 | AI Market Analyst | BLOCKED | No approved LLM provider/key or validated grounding/evaluation policy is configured |
| F17 | Automated Research Reports | BLOCKED | Requires persistent, versioned data snapshots; no database or report store is present |
| F18 | Shareable Research & Media | DONE | `/share/token/:mint` generates server-rendered metadata/Open Graph images and links to server-generated CSV/JSON snapshot exports |
| F19 | Embeddable Widgets | DONE | `/embed/discovery` and `/embed/token/:mint` provide two iframe-ready live widgets with attribution and explicit provider error states |
| F20 | Watchlist & Alerts | BLOCKED | Requires authenticated ownership/persistence and user-opted-in delivery channels, none configured |
| F21 | Public Analytics API | DONE | Versioned read-only discovery, event, and token endpoints are available under `/api/v1`; discovery/events response metadata and cache behavior are documented |
| F22 | AI Agent Skill | DONE | `npm run analytics -- discovery --json` returns versioned machine-readable candidates; real public-provider output and validation errors were verified |
| F23 | Tokenized Stocks Dashboard | BLOCKED | UI added; no verified mint-to-issuer-to-underlying mapping or real asset registry |
| F24 | Stock Price Divergence | BLOCKED | UI added; licensed/synchronized equity feed unavailable |
| F25 | After-Hours Stock Intelligence | BLOCKED | Exchange calendar and adjusted equity history unavailable |
| F26 | Tokenized Stock Adoption | BLOCKED | Requires verified holder snapshots and issuer/asset registry |
| F27 | TradFi vs DeFi Analytics | BLOCKED | Requires licensed, synchronized, corporate-action-adjusted equity and crypto series |
| F28 | Tokenized Assets Reports | BLOCKED | No validated F24/F25 snapshot/report yet |
| F29 | Universal Authentication | BLOCKED | Sign-in modal and wallet entry are present; provider callbacks/email delivery/database sessions are not configured |
| F30 | Personal Watchlist & Dashboard | IN_PROGRESS | Guest browser-only Favorites are implemented; server ownership, cross-device sync, and account linking remain |

### Status counts

| Status | Count |
|---|---:|
| DONE | 7 |
| IN_PROGRESS | 6 |
| TODO | 0 |
| BLOCKED | 17 |
| Total | 30 |

## API and data baseline

| Item | Result |
|---|---|
| GeckoTerminal `/networks/solana/new_pools` | Verified successfully via public fallback |
| GeckoTerminal `/networks/solana/trending_pools` | Verified successfully via public fallback |
| Existing `/api/cg/early-radar` | Verified locally; returns real candidates and pool metrics |
| `/api/analytics/discovery` | Verified locally; returned 10 candidates from 40 scanned pools |
| `/api/cg/token-intelligence/:mint` | Verified locally with a real mint; returned token pools and 12 OHLCV candles |
| Daily OHLCV selection | Live `/api/cg/token-intelligence/:mint?period=7d` and `period=30d` requests returned 7 and 30 candles respectively |
| `/api/v1/analytics/discovery` | Versioned endpoint added; invalid liquidity input verified to return HTTP 400 with version/cache headers |
| `/api/v1/analytics/events` and `/api/v1/tokens/:mint` | Versioned public endpoints added; invalid inputs return explicit errors |
| `/api/v1/tokens/:mint/export` | Live CSV export returned current token data with attachment and version headers; invalid mint returned HTTP 400 |
| `npm run analytics -- discovery --json` | Verified against the public provider; emitted versioned JSON with candidate data and source metadata |
| `/share/token/:mint/opengraph-image` | Verified invalid-mint fallback renders an Open Graph PNG with HTTP 200 and clear unavailable-data state |
| Cross-DEX pricing | Pool USD price and divergence calculation covered by focused unit assertions |
| Embeddable token widget | `/embed/token/:mint` returned HTTP 200 in production smoke test |
| Invalid mint contract | Verified `/api/cg/token-intelligence/not-a-mint` returns HTTP 400 |
| Local P0 pages | `/`, `/analytics`, `/analytics/discovery`, `/tokens/:mint`, `/compare`, `/analytics/events`, `/embed/discovery`, and `/share/token/:mint` returned HTTP 200 |
| Dark dashboard shell | Added prototype-matched responsive sidebar, header search, sign-in modal, and analytics navigation |
| Tokenized asset routes | `/analytics/stocks`, `/analytics/stocks/divergence`, `/analytics/stocks/after-hours` render honest unavailable-feed states |
| Guest watchlist | `/watchlist` and `/account` provide local UI; server watchlist/auth is not implemented |
| CoinGecko Pro/Demo API | Server configuration is retained; availability depends on deployment secrets |
| Historical OHLCV depth | Token detail requests 12-hour hourly or 7d/30d daily candles; provider availability is shown per selected window |
| Database | None; no persistence/migration was introduced |

## Duplicates

- Long-Tail Accumulation Radar is distinct from F02 Discovery but should feed Discovery candidates.
- Wallet Radar is an implementation of the original wallet/liquidity feature and contributes to F09/F10 only partially.
- F02, F11, F15, F18, F19, F21, and F22 now have verified implementations; F01, F06, F07, F10, F13, and F30 remain partial.
- v3 adds F23–F30. No verified equity feed, auth provider, database, or issuer registry is present.

## Pending verification

- Browser interaction checks for `/compare`, `/analytics/events`, and `/embed/discovery`
- API timeout, 429, missing-field, stale, and partial-data states
