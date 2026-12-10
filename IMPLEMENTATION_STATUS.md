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
| F01 | Token Intelligence Dashboard | IN_PROGRESS | `/tokens/:mint` and `/api/cg/token-intelligence/:mint` now provide real price/liquidity/pools and 12h OHLCV; longer periods and Helius trades remain |
| F02 | Token Discovery | IN_PROGRESS | `/analytics/discovery` and `/api/analytics/discovery` provide real deduplicated mint candidates, filters, sources, timestamps, and Unknown launchpad labels |
| F03 | Token Lifecycle Analytics | TODO | Requires reproducible historical snapshots and sufficient OHLCV depth |
| F04 | Launchpad Survival Analytics | BLOCKED | Launchpad cohorts need a consistent launch timestamp, denominator, and 7d/30d backfill |
| F05 | Token Survival Probability | TODO | Do not expose before temporal validation |
| F06 | Smart Event Detection | TODO | Monitor and Helius event evidence are available; rules and tests remain |
| F07 | Token Risk Score | TODO | Wallet audit currently has partial slippage/risk signals, not the full F07 model |
| F08 | Whale Intelligence | TODO | Holder/owner snapshots and public transaction linkage are not implemented |
| F09 | Holder Distribution Analytics | TODO | Requires verified holder snapshot coverage |
| F10 | Liquidity Intelligence | IN_PROGRESS | Pool reserve/liquidity and migration data exist in token/wallet audit |
| F11 | Cross-DEX Analytics | TODO | Pool data exists; normalized cross-pool divergence UI remains |
| F12 | Narrative Rotation Tracker | TODO | Taxonomy and category mapping require validation |
| F13 | Solana Market Intelligence | IN_PROGRESS | `/analytics` provides a covered-sample landing shell and live discovery KPIs |
| F14 | Historical Pattern Analysis | TODO | Requires cohort snapshots and methodology |
| F15 | Token Comparison | TODO | No implementation |
| F16 | AI Market Analyst | TODO | No LLM integration; no generated facts or claims |
| F17 | Automated Research Reports | TODO | No report/snapshot persistence yet |
| F18 | Shareable Research & Media | TODO | No server-side export/Open Graph implementation yet |
| F19 | Embeddable Widgets | TODO | No implementation |
| F20 | Watchlist & Alerts | TODO | No private persistence or opt-in delivery channels |
| F21 | Public Analytics API | TODO | Existing private feature routes are not public stable contracts |
| F22 | AI Agent Skill | TODO | Existing CLI has monitor commands, not analytics JSON commands |
| F23 | Tokenized Stocks Dashboard | BLOCKED | UI added; no verified mint-to-issuer-to-underlying mapping or real asset registry |
| F24 | Stock Price Divergence | BLOCKED | UI added; licensed/synchronized equity feed unavailable |
| F25 | After-Hours Stock Intelligence | BLOCKED | Exchange calendar and adjusted equity history unavailable |
| F26 | Tokenized Stock Adoption | TODO | Requires verified holder snapshots and issuer/asset registry |
| F27 | TradFi vs DeFi Analytics | TODO | Requires synchronized adjusted equity and crypto series |
| F28 | Tokenized Assets Reports | BLOCKED | No validated F24/F25 snapshot/report yet |
| F29 | Universal Authentication | BLOCKED | Sign-in modal and wallet entry are present; provider callbacks/email delivery/database sessions are not configured |
| F30 | Personal Watchlist & Dashboard | IN_PROGRESS | Guest browser-only Favorites are implemented; server ownership, cross-device sync, and account linking remain |

## API and data baseline

| Item | Result |
|---|---|
| GeckoTerminal `/networks/solana/new_pools` | Verified successfully via public fallback |
| GeckoTerminal `/networks/solana/trending_pools` | Verified successfully via public fallback |
| Existing `/api/cg/early-radar` | Verified locally; returns real candidates and pool metrics |
| `/api/analytics/discovery` | Verified locally; returned 10 candidates from 40 scanned pools |
| `/api/cg/token-intelligence/:mint` | Verified locally with a real mint; returned token pools and 12 OHLCV candles |
| Invalid mint contract | Verified `/api/cg/token-intelligence/not-a-mint` returns HTTP 400 |
| Local P0 pages | `/`, `/analytics`, `/analytics/discovery`, and `/tokens/:mint` returned HTTP 200 |
| Dark dashboard shell | Added prototype-matched responsive sidebar, header search, sign-in modal, and analytics navigation |
| Tokenized asset routes | `/analytics/stocks`, `/analytics/stocks/divergence`, `/analytics/stocks/after-hours` render honest unavailable-feed states |
| Guest watchlist | `/watchlist` and `/account` provide local UI; server watchlist/auth is not implemented |
| CoinGecko Pro/Demo API | Server configuration is retained; availability depends on deployment secrets |
| Historical OHLCV depth | At least 12-hour hourly candles are used by the current radar |
| Database | None; no persistence/migration was introduced |

## Duplicates

- Long-Tail Accumulation Radar is distinct from F02 Discovery but should feed Discovery candidates.
- Wallet Radar is an implementation of the original wallet/liquidity feature and contributes to F09/F10 only partially.
- No existing F01–F22 analytics route or module was found.
- v3 adds F23–F30. No verified equity feed, auth provider, database, or issuer registry is present.

## Pending verification

- Unit tests for CoinGecko scoring and wallet audit
- Production build
- Discovery and token detail routes
- API timeout, 429, missing-field, stale, and partial-data states
