# Release verification snapshot

Recorded on 2026-12-26 UTC for `release/production-ready`. The latest application source is `0cd1bfc`, including shared quota and UI. Its fresh build is **not verified**: Next's local shared dependency tree is incomplete. The last complete build snapshot was `afc747c`; the protected hosted preview remains `574eab7`. Production remains source `6b422f0`. A production dependency audit now blocks release.

## Release status

| Priority | Verified | Blocked | In progress |
|---|---:|---:|---:|
| P0 | 7 | 1 | 0 |
| P1 | 6 | 1 | 0 |
| P2 | 6 | 2 | 0 |
| P3 | 3 | 0 | 0 |
| P4 | 4 | 3 | 0 |
| P5 | 0 | 1 | 0 |
| Total | 26 | 8 | 0 |

The pilot is tracked separately. **Release decision: HOLD.**

The user has conditionally authorized production push and deployment after work is complete and tests pass; no repeat approval is needed. The provider is **Helius Free**. The approved shared Monitor allocation is **900,000 credits per month**, implemented conservatively over rolling 31 days; it supersedes 500,000. Quota code and UI are independently verified. Production configuration and database remain unchanged; the new allocation is configured only for `preview-auth`.

**Safety stop:** `npm audit --omit=dev --json` exited 1 and reported 3 critical package entries, 41 high, 69 moderate and 11 low. Critical entries include Next.js 14.2.35, next-auth 4.24.11 and protobufjs. The suggested Next fix, 16.5.3, is a major upgrade, requiring compatibility verification; no automatic `audit fix --force` was run. Application reachability and each advisory still require triage. External `dependency-audit-verification.json` and `DEPENDENCY-AUDIT-001.*` preserve the actual audit. The user's Phase 6 stop-on-critical-safety rule pauses the pipeline. The systemd release service was stopped; no production push or deployment was performed.

`MONITOR-HISTORY-QUOTA-001` is VERIFIED at task `dd2fbc6`, integrated `bc77477`: atomic PostgreSQL reservations, rolling shared/account limits, one-page shared pagination and bounded leases. Baseline provider use without a budget was reproduced; restricted-role local PostgreSQL concurrency, forced release failure, 15 regression tests, TypeScript and diff checks passed. Independent Sol second-pass review approved. Reservations are conservative: failures and expired pre-dispatch admissions can consume internal allowance without an actual provider bill. The lease/abort bounds normal operation; Helius offers no fencing against arbitrary worker suspension. Other Helius workloads are outside this Monitor ledger.

`MONITOR-QUOTA-UI-001` is VERIFIED at task `0c14876`, integrated `0cd1bfc`: actual baseline quota-message failure exit 1; 52 new targeted cases and 148 total browser cases exit 0; TypeScript and diff checks exit 0. Independent Terra reviewed final frozen file hashes before commit. Root viewed the four quota captures across 390/1365px and standard/orange themes. The earlier 96-case terminal-only run is not used as persisted verification evidence. External `quota-ui-recovery.json` and `MONITOR-QUOTA-UI-recovery-*` logs are authoritative.

`RELEASE-GATE-002` remains BLOCKED: on source `0cd1bfc`, all 20 logic commands and TypeScript passed, then build exited 1 (`Cannot find module './impl'` inside the shared Next dependency tree). Packaging and HTTP/browser steps after that build were not run. Do not claim the prior build as verification of this candidate. Fresh isolated physical dependencies and dependency remediation are required before retrying.

`PREVIEW-003` is now VERIFIED for source `574eab7`: short-lived protected-preview access and a real wallet challenge verified history POST and SSE for anonymous, Free, Standard, Premium, grant, expired and downgraded states. Paid states reached the genuine missing-provider-key response without market calls. Temporary users, orders, grants and nonces were removed; remaining counts were zero. This verifies authorization, without claiming live-provider delivery or repeated interactive Google sign-in. Later product changes require an updated preview.

`POSTGRES-WSL-001` is VERIFIED at task `87a0391`, integrated `f3eaa82`: four Windows lifetime regression cases failed before the fix, then all 11 offline release tests passed. A hidden foreground WSL process spans disposable PostgreSQL startup, the Windows test and cleanup. Two interrupted billing attempts are retained; the final attempt passed all 16 pricing cases, local sessions and Radar/browser checks. Idle shutdown remains an inferred cause; actual long-test recovery is recorded.

`RELEASE-GATE-001` verified application snapshot `afc747c`, with only the reviewed runner fix changed to `f3eaa82`. All 28 distinct existing commands passed: 19 logic checks, TypeScript, fresh build, 109 routes, packaging, three HTTP/browser suites and 11 offline release tests. External `final-gate.json` preserves failed attempts and actual exits. This snapshot does not cover later transport or quota changes.

`HELIUS-FREE-001` is VERIFIED at task `0010d67`, integrated `14514f8`: shared keys default to terminal `MONITOR_POLLING_ONLY` before any WebSocket, timer or listener. Own keys retain their existing path; shared enhanced transport needs explicit server configuration. Baseline failure, 13 access checks, six cleanup checks, one history regression, TypeScript and independent Sol review are recorded. Free excludes `transactionSubscribe` according to [Helius documentation](https://www.helius.dev/docs/rpc/websocket). Its [credits documentation](https://www.helius.dev/docs/billing/credits) prices the currently used legacy history API at 100 credits per call.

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
| `SECURITY-DEPS-001` | Triage and remediate critical production dependency advisories using compatible supported patches, then rerun the release gate. No blind forced upgrade. |
| `RELEASE-GATE-002` | Restore an isolated, complete dependency installation; rebuild the exact final source and finish post-build checks. |
| `PREVIEW-004` | New protected build and hosted checks are blocked by the safety stop. Preview quota migration/configuration are prepared; new source was not published. |
| `MARKET-001` | Production CoinGecko token metadata succeeded. Helius rejected the transaction subscription on 2026-12-26. Eligible subscription access and the remaining live/UI checks are required. |
| `SIGNAL-002` | Continuous seven-day collection with an approved provider and a continuously running worker. |
| `PREVIEW-001` | Conversion evidence, monitoring alert delivery and rollback rehearsal. Preview runtime-log retrieval works, but the observed production window had no logged errors and does not establish alert delivery. |
| `DEPENDENCIES-001` | Validated issuance cohorts, holder data, licensed benchmarks, external delivery and AI dependencies. |

| Updated preview | Source `574eab7` is verified; later transport and quota changes require a fresh protected build and checks before release. |
| `MONITOR-QUOTA-001` | Confirm shared provider budget and streaming entitlement, then enforce per-account usage/concurrency limits and bounded stream lifetime across instances. The initial membership gate does not establish these controls. |

The [queue](queue.json) defines the acceptance criteria. The external release state directory contains `report.md`, `state.json`, `auth-003-verification.json`, `preview-auth.json` and command logs with exit codes. The preview account and portfolio checks used the isolated test database. The previous preview OAuth secret was disabled in Google after replacement.

## Operational observations

On 2026-12-26 at approximately 06:15 UTC, the protected preview stream returned a `needsApiKey` error event and closed when Helius was unconfigured. HTTP 200 is the SSE transport status and does not mean live data was available. The Smart Money directory returned 20 entries marked `public-label-identity-unverified`; this verifies directory availability, not identity or investment results. The Vercel preview runtime logs recorded two informational lines for that directory request, including Node's DEP0169 dependency warning. The production error query for the preceding hour returned no clusters. These bounded observations do not close `MARKET-001` or the monitoring gate.

See [operational evidence](OPERATIONS.md) for the commands, limits and remaining rollback procedure. No cloud model call, real payment, deployment or production configuration change was made for `OPS-001`.

## Monitor UI recovery and fresh preview

The following paragraphs preserve the initial checkpoint; the completed hosted authorization checks above supersede the original CUA blocker.

The original D-drive draft and its failures are preserved. A new C-drive worktree resolved cross-volume dependency resolution. The browser fixture was corrected for `/monitor`, React hydration and the separate Next route announcer. External logs retain each failed setup run, the expected reproduction failure and passing checks. The fresh local build includes the monitor gate and UI; dependencies use a local junction, so it is not a portable prebuilt deployment artifact.

`PREVIEW-003` remains BLOCKED after partial verification: protected preview source `574eab7`, deployment `dpl_S351ynawYHFjTcXTNE1qTAqZCo8w` reached READY. The existing `preview-auth` isolation guard and branch-scoped credentials are preserved. Production remains at `dpl_FDmpY2gzZW6ukCGMkoXeH7TWcfat`, source `6b422f0`. Hosted anonymous stream returned 401 `MONITOR_SIGN_IN_REQUIRED` with private/no-store caching; checkout is disabled; pricing rows match the selected policy; anonymous deployment protection returned 302. Hosted POST history and signed-in checks remain unverified because CUA cannot initialize (kernel asset path, os error 3). Evidence is saved in external `preview-monitor-verification.json`.
