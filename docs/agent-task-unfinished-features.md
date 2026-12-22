# Завдання для агента: Не реалізований функціонал — Token Monitor

**Джерела:** `docs/FEATURES_AND_CHANGELOG.md`, `docs/coingecko-update/FEATURES.md`, `docs/coingecko-update/IMPROVEMENT_PLAN.md`, `IMPLEMENTATION_STATUS.md`, `docs/ROUTES.md`, `docs/UI_UX_SPECIFICATION.md`, `docs/architecture/ARCHITECTURE.md`. Статус: 2026-12-13/21.

## 1. Аналітичний огляд

### 1.1. Реалізовано (частково або частково)
- Live Monitor (Helius SSE/history + CoinGecko metadata)
- Early Radar (CoinGecko/GeckoTerminal scoring) — частково; реєстрація стримувань, heuristic scoring, один стрим на скану
- Wallet Radar / profile (RPC + CoinGecko enrichment)
- Smart Money tracker (RPC, Subglow, Helius/CoinGecko swaps)
- Demo Portfolios (market, limit, stop-loss, take-profit; analytics, export, reset)
- Tokenized Stocks (issuer pages, mint/symbol check, new listings, analytics, compare)
- Watchlists, Alerts (price-above/below, bounded batches, cooldown)
- Reports / historical signals (sample-only, gate requires ≥2 price samples)
- Account/favorites (PostgreSQL sync, guest import)
- Google OAuth + Solana wallet auth — частково (Google login не verified)

### 1.2. Заплановано, але НЕ реалізовано
- **Early Radar 2.0** — 3-4 "Watch Closely" signals, richer scoring (`lib/accumulationRadar.ts`), snapshot/holdings tables with buy/sell vs price drift panels.
- **Holder Analytics** — mint holder concentration/distribution via CoinGecko + GeckoTerminal; 24h/7d snapshot; top holders over 24h/7d change; 1h/2h/4h/8h/12h windowed concentration views.
- **Signal History** — append-only storage (UTC, mint, stage, score, strict/expanded flag, price/volume/liquidity/reserves), snapshots at 1/6/24h/7d, filter counts, snapshot chart, strict+expanded list.
- **Shareable Research** — `/reports` card (mint, price, volume, reserves, 4h/7d change), X/Twitter card, CSV export/full page + shareability of report cards.
- **Launchpad Survival** — issuance days vs 1/7/30-day growth rates (issuance vs token price).
- **Narrative Rotation** — trending token pools, narrative/momentum labels for Solana.
- **Embed Builder** — embedded widget for discovery / `/embed/discovery` (`/embed/token/[mint]` exists, discovery embed not wired).
- **Smart Money Overlap** — shared purchase detection across watchlisted wallets (`/api/smart-money/overlaps` exists but unverified; overlaps UI not shipped).
- **Externalized CoinGecko integration** — server routes for new/trending pools, pool OHLCV, per-token `multi` requests, 429/cache hardening; retry/backoff/429 semantics not finalized.
- **README/docs** — "How CoinGecko API is used" + "How Solana is used", GIF, token distribution/launchpad docs.
- **Submission** — @coingecko_api + @superteam listing.

### 1.3. Явно не реалізовано / заблоковано зовнішніми залежностями
- AI, narratives, lifecycle, adoption, research — потребують валідації data coverage, methodology або AI model; dedicated screens states the dependency.
- Google OAuth end-to-end login (credentials + callback per environment).
- Licensed traditional stock reference prices (after-hours, TradFi comparisons) — unavailable.
- Traditional benchmark providers / benchmark history — unavailable.
- Corporate-action and token redenomination providers — unavailable.
- Holder concentration & authoritative mint/freeze authority feeds — unverified.
- Traditional stock benchmark history — unavailable.
- External delivery for Alerts — not configured.
- Public portfolio sharing & leaderboards — not core release features.

## 2. Завдання для агента

### Scope
Виконувати поетапно. Не реалізовувати "AI narratives" або Research без валідації data/methodology.

### Phase 1 — Quick wins (кодовані, не залежані)
1. **Early Radar 2.0**: підсилити скоринг (`lib/accumulationRadar.ts`), додати 3-4 Watch Closely signal badges + snapshot/holdings panel.
2. **Signal History**: append-only БД-таблиця + 1h/6h/24h/7d snapshots + strict/expanded filter + chart; публічність через `/reports`.
3. **Shareable Research**: `/reports` card + X-card + CSV export/page; share URL for report.
4. **Smart Money Overlap**: wire `/api/smart-money/overlaps` and the UI panel.
5. **Externalized CoinGecko integration**: new/trending pools, pool OHLCV, `/tokens/multi/{addresses}` batching, explicit 429/cache semantics; retry/backoff; rate-limit boundary tests.
6. **Embed Builder**: `/embed/discovery` data wiring (`/embed/token/[mint]` already exists); keep `/embed/discovery` consistent with UI spec.

### Phase 2 — External dependency blocked
- Launchpad Survival, Narrative Rotation: заблоковано — потребують даних ліценит/verification; позначити як "blocked" у документації.
- Holder Analytics: потребує валідації mint/freeze authority feeds; implement read-only oracle + snapshot storage only if source is verifiable.
- AI/lifecycle/adoption screens: не реалізовувати до валідації.

### Deliverables
- Code changes in `app/api/...`, `lib/...`, new tables via migration in `supabase/migrations/`.
- Tests under `tests/` (focused HTTP + Chrome checks).
- Update `docs/FEATURES_AND_CHANGELOG.md`, `IMPLEMENTATION_STATUS.md`, `ROUTES.md`.
- Keep all "unavailable" flags honest; no success-shaped fallbacks.

### Acceptance criteria
- TypeScript check + focused tests pass.
- Chrome checks at 390px and 1365px for each UI touch point.
- Routes inventory passes with `node tests/verify_route_inventory.mjs`.
- Google OAuth remains unverified unless a credential/callback is configured.
- No external provider data is fabricated; unavailable states remain labeled.
