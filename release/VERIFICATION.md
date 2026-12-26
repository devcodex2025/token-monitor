# Release verification snapshot

Recorded on 2026-12-26 UTC for `release/production-ready`. The initial application build used source from `6b422f0`; the fresh local monitor verification build now includes the source committed as `2b2fd16`. The protected Vercel preview used `preview-auth` at `4d494c0`, which adds a build guard for the isolated preview environment. The live production deployment still reported source commit `6b422f0` after the preview checks.

## Release status

| Priority | Verified | Blocked | In progress |
|---|---:|---:|---:|
| P0 | 7 | 0 | 0 |
| P1 | 5 | 1 | 0 |
| P2 | 4 | 2 | 0 |
| P3 | 2 | 0 | 0 |
| P4 | 2 | 2 | 0 |
| P5 | 0 | 1 | 0 |
| Total | 20 | 6 | 0 |

The pilot is tracked separately. **Release decision: HOLD.**

Latest local addition: `STREAM-CLEANUP-001`, task commit `32efc8e`, integrated as `ba56e2c`. Six lifecycle fixture tests reproduce failures before the fix (exit 1) and pass afterward (exit 0). Existing monitor access tests (11), TypeScript and diff checks exit 0. Independent read-only Sol review approved before commit. Reader/body cancellation, request abort, constructor-time abort and late callbacks release or avoid upstream resources. This does not verify live transport behavior or complete provider usage quotas. External `STREAM-CLEANUP-001-*` logs and review preserve evidence.

The browser tool was retried during this continuation and still fails before initialization with the kernel-assets path error (os error 3). A read-only Vercel recheck confirms preview `dpl_S351ynawYHFjTcXTNE1qTAqZCo8w` is READY at `574eab7`, while production remains `dpl_FDmpY2gzZW6ukCGMkoXeH7TWcfat` at `6b422f0`. The new stream cleanup has not been deployed; hosted checks do not cover it. Sanitized recheck evidence is in external `preview-monitor-recheck.json`.

## Completed checks

| Task | Environment | Evidence |
|---|---|---|
| `PILOT-001` | Local | Reproduced the missing 4h observation window. The corrected documentation, TypeScript and exact-diff review passed. Pilot commit `6de3aa7`. |
| `AUTH-001` | Local | Google provider configuration accepts the configured origin and requires credentials. `verify_google_config.ts` |
| `AUTH-002` | Disposable PostgreSQL | Google callback persistence, wallet authentication, favorites and personal ownership passed. `verify_google_callbacks.ts`, `verify_wallet_auth_and_favorites.ts`, `verify_personal_ownership.ts` |
| `AUTH-003` | Protected preview | Real Google sign-in reached the workspace. The session and a new demo portfolio survived reload. A read-only query in the isolated preview database verified Google ownership, $1,000 in virtual cash and zero trades. The same portfolio returned HTTP 401 without an app session. |
| `AUTH-004` | Local HTTP and disposable PostgreSQL | Two test wallets signed real challenges and exercised account-scoped follows, favorites and portfolios. Concurrent resets returned 200 or 409. `verify_local_http_sessions.mjs`, commit `753f924`. |
| `BILL-001` | Disposable PostgreSQL and mocks | Exact 30-day and 365-day prices, mock quote and payment matching, expiry and plan limits passed. `verify_plans.ts` |
| `ENT-001` | Disposable PostgreSQL | Premium import limits, ownership and downgrade behavior passed. `verify_portfolio_import.ts` |
| `RADAR-001` | Local provider fixtures | HTTP 429 cooldown, stale cache, backoff, coalescing and batching passed. `verify_radar_limits.ts` |
| `RADAR-002` | Local HTTP, disposable PostgreSQL and Chrome | Radar scoring, report snapshots, CSV, sharing, embeds, Smart Money overlap and unavailable states passed at 390px and 1365px in standard and orange themes. `verify_radar_http.mjs`, commit `ce70cda`. |
| `WALLET-001` | Local provider fixtures | Wallet profile cursors, precision, section-specific failures and rate limiting passed. `verify_wallet_profile_provider.ts` |
| `SMART-001` | Local provider fixtures | Address validation, source attribution and missing metrics passed. `verify_smart_money.ts` |
| `MONITOR-001` | Local provider fixtures | Token metadata fallback and bounded wallet audit pagination passed. `verify_token_info_providers.ts`, `verify_wallet_audit_pagination.ts` |
| `PERSONAL-001` | Disposable PostgreSQL | Portfolio order transitions, alert cooldown and owner boundaries passed. `verify_portfolio_orders.ts`, `verify_price_alerts.ts` |
| `SIGNAL-001` | Disposable PostgreSQL | Append-only history, observation windows and unavailable pools passed. `verify_observations_and_registry.ts` |
| `TRACKER-001` | Local provider fixtures | Partial and unavailable quotes, unpriced holdings and quote freshness passed. `verify_portfolio_tracker.ts`, `verify_quote_freshness.ts` |
| `UI-001` | Clean local build, disposable PostgreSQL and Chrome | Build, TypeScript, 109 routes and standalone packaging passed. Mocked billing HTTP checks covered stale prices, legacy settlement, replay, expiry and access. All 16 pricing scenarios passed across two widths, two themes and four account states. `verify_route_inventory.mjs`, `verify_standalone.mjs`, `verify_billing_http.mjs` |
| `PREVIEW-002` | Protected preview | Deployment reached `READY`, anonymous platform requests redirected to Vercel authentication, and authorized requests confirmed the reports API was readable and checkout was disabled. The Google callback used the preview origin. |
| `OPS-001` | Read-only production HTTP | The existing `verify_deployed_app.mjs` passed Google callback origin, wallet provider, PostgreSQL coverage query, anonymous portfolio/watchlist denial and six page responses. TypeScript and clean-worktree checks passed. All three recorded commands exited 0. |
| `MONITOR-ACCESS-001` | Local provider/session/membership fixtures | Both monitor routes require Standard/Premium or a grant before using the shared server key. Existing own-key access is retained. Anonymous, Free, expiry, downgrade, grants, lookup errors, validation and zero upstream calls on denial are covered by 11 passing TAP tests. History regression and TypeScript pass. Independently reviewed commit `2fd0866`. |

| `MONITOR-UI-001` | Local Chrome fixtures, fresh production build | Reproduced the missing access message against baseline UI (expected exit 1). All 40 scenarios pass at 390/1365px in both themes: initial denials, revoked polling/pagination, own-key UI flow and pricing. TypeScript, 109-route inventory and standalone exclusion/sharp checks exit 0. Independent Terra review approved. Task commit `2b2fd16`, integrated as `7b612a1`. |

The offline runner tests passed on Windows and Ubuntu WSL. The systemd user manager restarted a simulated failed worker and recovered its checkpoint. The suite also verified the process lock, quota pauses with and without a reset time, and Windows child-process cleanup.

The live billing endpoint returned HTTP 200 with checkout enabled and the expected 7/12 USDC prices for 30 days and 70/120 USDC for 365 days. Payment settlement was tested with fixtures. The clean build reported Browserslist data age and a transitive WalletConnect dependency warning.

## Open gates

| Task | Remaining evidence |
|---|---|
| `MARKET-001` | Production CoinGecko token metadata succeeded. Helius rejected the transaction subscription on 2026-12-26. Eligible subscription access and the remaining live/UI checks are required. |
| `SIGNAL-002` | Continuous seven-day collection with an approved provider and a continuously running worker. |
| `PREVIEW-001` | Conversion evidence, monitoring alert delivery and rollback rehearsal. Preview runtime-log retrieval works, but the observed production window had no logged errors and does not establish alert delivery. |
| `DEPENDENCIES-001` | Validated issuance cohorts, holder data, licensed benchmarks, external delivery and AI dependencies. |

| `PREVIEW-003` | New preview is READY and partial GET checks pass. Hosted history POST and signed-in states require restoration of the protected browser tool. |
| `MONITOR-QUOTA-001` | Confirm shared provider budget and streaming entitlement, then enforce per-account usage/concurrency limits and bounded stream lifetime across instances. The initial membership gate does not establish these controls. |

The [queue](queue.json) defines the acceptance criteria. The external release state directory contains `report.md`, `state.json`, `auth-003-verification.json`, `preview-auth.json` and command logs with exit codes. The preview account and portfolio checks used the isolated test database. The previous preview OAuth secret was disabled in Google after replacement.

## Operational observations

On 2026-12-26 at approximately 06:15 UTC, the protected preview stream returned a `needsApiKey` error event and closed when Helius was unconfigured. HTTP 200 is the SSE transport status and does not mean live data was available. The Smart Money directory returned 20 entries marked `public-label-identity-unverified`; this verifies directory availability, not identity or investment results. The Vercel preview runtime logs recorded two informational lines for that directory request, including Node's DEP0169 dependency warning. The production error query for the preceding hour returned no clusters. These bounded observations do not close `MARKET-001` or the monitoring gate.

See [operational evidence](OPERATIONS.md) for the commands, limits and remaining rollback procedure. No cloud model call, real payment, deployment or production configuration change was made for `OPS-001`.

## Monitor UI recovery and fresh preview

The original D-drive draft and its failures are preserved. A new C-drive worktree resolved cross-volume dependency resolution. The browser fixture was corrected for `/monitor`, React hydration and the separate Next route announcer. External logs retain each failed setup run, the expected reproduction failure and passing checks. The fresh local build includes the monitor gate and UI; dependencies use a local junction, so it is not a portable prebuilt deployment artifact.

`PREVIEW-003` remains BLOCKED after partial verification: protected preview source `574eab7`, deployment `dpl_S351ynawYHFjTcXTNE1qTAqZCo8w` reached READY. The existing `preview-auth` isolation guard and branch-scoped credentials are preserved. Production remains at `dpl_FDmpY2gzZW6ukCGMkoXeH7TWcfat`, source `6b422f0`. Hosted anonymous stream returned 401 `MONITOR_SIGN_IN_REQUIRED` with private/no-store caching; checkout is disabled; pricing rows match the selected policy; anonymous deployment protection returned 302. Hosted POST history and signed-in checks remain unverified because CUA cannot initialize (kernel asset path, os error 3). Evidence is saved in external `preview-monitor-verification.json`.
