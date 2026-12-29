# Analytics work queue
   Протестовано — BLOCKED initially by ASCII delimiter in check. node -e "require('assert').equal(new Set(require('fs').readFileSync('docs/analytics-work.md','utf8').match(/(?<=^\d+\. )\/\S+/gm)).size,10)" (10 unique routes, 0); git diff --check (0). Виконано (VERIFIED) 7c2a326

Preview origin https://token-monitor-2-git-preview-auth-starforce-digital.vercel.app

Use real observations, report sample scope and missing data, and never fabricate reference prices. Each item requires unit tests and a local commit. Evidence follows each row.

## Local release checks

All ten pages verified locally on 2026-12-29. No deployment or merge.

- `node_modules/.bin/tsx.cmd --test tests/adoption.test.ts tests/distribution.test.ts tests/eventsFilter.test.ts tests/lifecycle.test.ts tests/launchpads.test.ts tests/narratives.test.ts tests/research.test.ts tests/divergence.test.ts tests/afterHours.test.ts tests/stockReturns.test.ts` — 29 passed, exit 0.
- `npm.cmd run build` — exit 0 with DATABASE_URL empty. Nonfatal warnings from Browserslist and WalletConnect's dependency tree.
- `node tests/verify_route_inventory.mjs` — 109 routes, exit 0.
- `node tests/verify_analytics_browser.mjs` — 20 live page checks in headless Chrome (390 and 1365 px), exit 0. The browser harness runs a temporary loopback server without database writes. It uses synthetic reference inputs locally to exercise both comparisons. Next warns about standalone output with the programmatic server.
- `git diff --check` — exit 0.

## Using historical equity references

Select an xStock and download the UTC template on Divergence or TradFi vs DeFi. Fill the USD column from an authorized feed, using prices normalized per token equivalent. Remove unpriced rows, then paste the CSV and select Match prices. Input stays in the tab. The app checks ticker, UTC timestamps, unique rows, positive prices and session boundaries. It cannot verify the supplied source, split adjustments or exchange ratio. These are historical comparisons, with no live equity connector.

After-hours uses the [NYSE scheduled core calendar](https://ir.theice.com/press/news-details/2025/NYSE-Group-Announces-2026-2027-and-2028-Holiday-and-Early-Closings-Calendar/default.aspx) and [CoinGecko pool candles](https://docs.coingecko.com/reference/pool-ohlcv-contract-address). A candle close represents the last trade in a 15-minute interval, not an exchange auction print. New holder counts are not supplied by the stock importer.

## Page queue

1. /analytics/events — retry and refresh, filter by severity and token, distinguish empty results.
   Протестовано — Resolved BLOCKED tsc --noEmit --incremental false (1, missing state declarations). node_modules/.bin/tsx.cmd --test tests/eventsFilter.test.ts (2 passed, 0), node_modules/.bin/tsc.cmd --noEmit --incremental (0); git diff --check (0). Виконано (VERIFIED) 8144f41
2. /stocks/analytics — issuer and asset category breakdown with measured coverage.
   Протестовано — node_modules/.bin/tsx.cmd --test tests/distribution.test.ts (2 passed, 0), node_modules/.bin/tsc.cmd --noEmit --incremental (0); git diff --check (0). Виконано (VERIFIED) 7a13fe3
3. /analytics/stocks/adoption — issuer breadth, trading participation and holder history where observed.
   Протестовано — node_modules/.bin/tsx.cmd --test tests/adoption.test.ts (2 passed, 0), node_modules/.bin/tsc.cmd --noEmit --incremental (0); git diff --check (0). Виконано (VERIFIED) d862b7f
4. /analytics/lifecycle — historical changes and coverage by mint.
   Протестовано — `node_modules/.bin/tsx.cmd --test tests/lifecycle.test.ts` (5 passed, exit 0), `node_modules/.bin/tsx.cmd "$env:TEMP/tm-analytics-work-56ba9/storage.mjs"` (exit 0), `node_modules/.bin/tsx.cmd --test tests/lifecycle.test.ts` (5 passed, exit 0), `node_modules/.bin/tsx.cmd tests/verify_ohlcv_selection.ts` (exit 0), `node_modules/.bin/tsc.cmd --noEmit --incremental` (exit 0), `git diff --check` (exit 0), `node_modules/.bin/tsx.cmd --test tests/lifecycle.test.ts` (6 passed, exit 0), `node_modules/.bin/tsc.cmd --noEmit --incremental` (exit 0), `git diff --check` (exit 0). PGlite applied local migrations and passed three storage assertions. Live SOL / USDC returned 24/24 closed candles. Виконано (VERIFIED) 760bd6f
5. /analytics/launchpads — group pools by documented launch venue, disclose unclassified pools.
   Протестовано — `node_modules/.bin/tsx.cmd --test tests/launchpads.test.ts` (4 passed, exit 0) × 2, `node_modules/.bin/tsc.cmd --noEmit --incremental` (exit 0), `git diff --check` (exit 0). Live new and trending lists returned 20 pools each. Checked base-token graduation fields on a live batch. Виконано (VERIFIED) b3264cf
6. /analytics/narratives — group tokens by provider categories and compare activity.
   Протестовано — `node_modules/.bin/tsx.cmd --test tests/narratives.test.ts` (3 passed, exit 0) × 2, `node --check tests/verify_browser_cdp.mjs` (exit 0), `node_modules/.bin/tsc.cmd --noEmit --incremental` (exit 0), `git diff --check` (exit 0). Live batch returned 25 unique mints, 5 shared and 25 measured across 5 categories. Виконано (VERIFIED) 11ec00d
7. /analytics/research — data-backed reports with evidence and sample time.
   Протестовано — `node_modules/.bin/tsx.cmd --test tests/research.test.ts` (2 passed, exit 0) × 2, `node_modules/.bin/tsc.cmd --noEmit --incremental` (exit 0), `git diff --check` (exit 0). Виконано (VERIFIED) e570fb2
8. /analytics/stocks/divergence — match timed USD quotes and reject stale pairs.
   Протестовано — `node_modules/.bin/tsx.cmd --test tests/divergence.test.ts` (3 passed, exit 0) × 2, `node_modules/.bin/tsc.cmd --noEmit --incremental` (exit 0), `git diff --check` (exit 0). Reference input is local CSV, not a live equity feed. Live NVDAx check returned 653 traded bars, 92 core-session closes. Виконано (VERIFIED) 2a592d7
9. /analytics/stocks/after-hours — compare observations against exchange session boundaries.
   Протестовано — `node_modules/.bin/tsx.cmd --test tests/afterHours.test.ts` (3 passed, exit 0) × 3, `node_modules/.bin/tsc.cmd --noEmit --incremental` (exit 0), `git diff --check` (exit 0). Виконано (VERIFIED) ceb2a4a
   Resolved BLOCKED — `node_modules/.bin/tsc.cmd --noEmit --incremental` (exit 1, TS7053 session phase widened to string). Preserved the phase union.
10. /analytics/stocks/tradfi-defi — compare matched equity and token returns over identical intervals.
   Протестовано — `node_modules/.bin/tsx.cmd --test tests/stockReturns.test.ts` (2 passed, exit 0) × 2, `node_modules/.bin/tsc.cmd --noEmit --incremental` (exit 0), `git diff --check` (exit 0). Equity observations come from the local reference input. Виконано (VERIFIED) 4ec782d

## Preview integration on 70bb57d

Adapted six page queries to await Next.js 16 search parameters. All twelve original analytics commits are preserved.

Протестовано — node_modules/.bin/tsx.cmd --test tests/adoption.test.ts tests/distribution.test.ts tests/eventsFilter.test.ts tests/lifecycle.test.ts tests/launchpads.test.ts tests/narratives.test.ts tests/research.test.ts tests/divergence.test.ts tests/afterHours.test.ts tests/stockReturns.test.ts (29 passed, exit 0), node --test tests/verify_preview_isolation.mjs (12 passed, exit 0), npm.cmd run typecheck (exit 0), npm.cmd run build (exit 0), node --env-file=<project>/.env tests/verify_analytics_browser.mjs with temporary NEXTAUTH_SECRET (20 Chrome checks, exit 0), git diff --cached --check (exit 0). Виконано (VERIFIED) 5d1b462

## Stock chart follow-up

Resolved BLOCKED on b3d66bc — authenticated Vercel checks on all three chart pages returned a pool loading error. The complete 836-asset directory triggered 28 token quote requests before one pool lookup.

Resolved BLOCKED during initial STOCK_CHARTS_ONLY=1 node tests/verify_analytics_browser.mjs run. Three mobile assertions timed out (exit 0 despite assertion failure, corrected the test exit code). Node HTTP diagnostics showed 429 responses to background new and trending pool scans before the first chart request.

Resolved BLOCKED on repeat without a key (exit 1), 5/6 checks passed, final desktop comparison timed out. Reuse verified choices for five minutes to avoid repeated registry and RPC requests.

Протестовано — node_modules/.bin/tsx.cmd --test tests/adoption.test.ts tests/distribution.test.ts tests/eventsFilter.test.ts tests/lifecycle.test.ts tests/launchpads.test.ts tests/narratives.test.ts tests/research.test.ts tests/divergence.test.ts tests/afterHours.test.ts tests/stockReturns.test.ts tests/stockChoices.test.ts (30 passed, exit 0), npm.cmd run typecheck (exit 0), npm.cmd run build (exit 0), STOCK_CHARTS_ONLY=1 node tests/verify_analytics_browser.mjs with temporary NEXTAUTH_SECRET and no market key (6 passed, exit 0), git diff --check (exit 0). Виконано (VERIFIED) [chart revision]
