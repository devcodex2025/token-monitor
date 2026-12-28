# FEATURE_MATRIX.md

Persistent requirement tracker. Statuses: NOT_IMPLEMENTED, PARTIALLY_IMPLEMENTED, IN_PROGRESS, IMPLEMENTED, VERIFIED, FAILED, BLOCKED, UNVERIFIED. Only VERIFIED counts toward completion.

Release verification snapshot for 2026-12-26. The clean build, TypeScript and all 109 route entries passed. The [verification record](release/VERIFICATION.md) lists the environment and evidence for each release task.

## Актуальний порядок робіт

Реалізовані функції, межі перевірки та порядок завершення за користю для продукту: [PRODUCT_ROADMAP.md](release/PRODUCT_ROADMAP.md). Account settings, логотипи, holdings allocation і Bklit P&L реалізовані; UI-гілка ще очікує фінального gate та rollout.

## Routing and platform
- REQ-01: App Router pages exist (109 entry points) — VERIFIED — tests/verify_route_inventory.mjs — docs/ROUTES.md
- REQ-02: TypeScript type check — VERIFIED — npx tsc --noEmit
- REQ-03: Production build (next build) — VERIFIED locally (2026-12-26)

## Live Monitor
- REQ-10: Helius SSE + metadata (CoinGecko/GeckoTerminal fallback to Helius) — PARTIALLY_IMPLEMENTED — docs/FEATURES_AND_CHANGELOG.md — app/monitor, lib/jupiter* / helius
- REQ-11: Early Radar (4 checks, Watch Closely badges) — VERIFIED (browser Chrome checks) — docs/coingecko-update/FEATURES.md, lib/accumulationRadar.ts
- REQ-12: Wallet Radar / profile — PARTIALLY_IMPLEMENTED — lib/walletRadar / app/analytics
- REQ-13: Smart Money tracker — PARTIALLY_IMPLEMENTED — app/smart-money, /api/smart-money
- REQ-14: Demo Portfolios (market/limit/stop/take-profit, analytics, export, reset) — IMPLEMENTED — HTTP/browser checks per docs
- REQ-15: Tokenized Stocks issuer pages + new listings — PARTIALLY_IMPLEMENTED
- REQ-16: Watchlists and price alerts — PARTIALLY_IMPLEMENTED — account/session scoped, bounded batch checks
- REQ-17: Reports / historical signals (strict/expanded, 1h/4h/6h/24h/7d) — IMPLEMENTED — append-only radar tables
- REQ-18: Account/favorites sync (PostgreSQL + guest import) — IMPLEMENTED — HTTP tests
- REQ-19: Google OAuth + Solana wallet auth — VERIFIED in protected preview and local HTTP fixtures, respectively — AUTH-003 and AUTH-004

## Phase-2 blocked features (documented)
- REQ-30: Launchpad Survival — BLOCKED — verified issuance/price cohorts missing
- REQ-31: Narrative Rotation — BLOCKED — category coverage and overlap rules missing
- REQ-32: Holder Analytics — BLOCKED — mint/freeze authority feeds unverified
- REQ-33: AI narratives/lifecycle/adoption/research — BLOCKED — validation/model dependency
- REQ-34: Traditional stock benchmark prices (after-hours, TradFi) — BLOCKED — licensed references unavailable
- REQ-35: External alert delivery — BLOCKED — not configured
- REQ-36: Google OAuth end-to-end — VERIFIED in protected preview — AUTH-003. The live production observation covers the provider and callback only.
- REQ-37: External CoinGecko retry/backoff semantics — IMPLEMENTED (retry/429/cache) — docs/FEATURES_AND_CHANGELOG.md
- REQ-38: Embed Builder `/embed/discovery` — IMPLEMENTED — /embed/token/[mint] exists; discovery iframe wired
- REQ-39: Smart Money Overlap UI + API — IMPLEMENTED — overlaps API wired, clears on change
- REQ-40: Signal History storage (append-only, snapshots) — IMPLEMENTED — migration 20261222014718
- REQ-41: Shareable Research (`/reports` card, X-card, CSV, share URL) — IMPLEMENTED

## Verification evidence
- TypeScript: PASS (2026-12-22)
- Route inventory: PASS (109 entries, 2026-12-22)
- Build: PASS (per docs)
- Browser checks (390px/1365px): recorded in docs/FEATURES_AND_CHANGELOG.md (2026-12-21)

## Known blockers
Launchpad, Narrative, Holder and AI features await verified data sources. External alert delivery remains unconfigured. Live provider coverage, seven-day collection and release observability remain open in the [release verification snapshot](release/VERIFICATION.md).
