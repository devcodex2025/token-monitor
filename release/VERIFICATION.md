# Release verification dashboard

Updated 2026-12-27 UTC. This snapshot supersedes the older 2026-12-26 dashboard. Source: `release/queue.json` checkpoint statuses plus the external account release gate. Counts describe scoped tasks, not complete product features.

| Priority | VERIFIED | BLOCKED |
|---|---:|---:|
| P0 | 15 | 2 |
| P1 | 11 | 1 |
| P2 | 16 | 2 |
| P3 | 7 | 0 |
| P4 | 9 | 1 |
| P5 | 0 | 1 |
| Total | 58 | 7 |

The verified pilot is additional. The new AI Skill/Jupiter/promo epic has10PLANNED implementation tasks (Rust optional); only its planning artifact is VERIFIED, no buying or video feature is implemented by this checkpoint. See [the new plan](AI_PORTFOLIO_COMMERCE_PROMO_PLAN.md). `ACCOUNT-DEMO-RELEASE-001` is an eighth open gate in the separate account queue. Product-wide deferred requirements remain in [the roadmap](PRODUCT_ROADMAP.md).

**Production-readiness decision: HOLD.** Production is READY at `61d04448dfba6fa69deadb1363450fff5ff8a9ec`, deployment `dpl_6mMgp8NN14ghFgsPKB2YddGMxB5S`, serving `token-monitor-2.vercel.app`. Read-only Vercel metadata reconfirmed this baseline during this checkpoint. Quota/auth hosted acceptance is recorded at exact source `4baf4ae8352002ae8a566df4ac21ae154829ee4b`, deployment `dpl_6DfRjHYw9TBd8DCCbQvHAiJHnkWA`. The stable preview currently serves READY UI source `d11b62a20b9da68e9cb6a3fa7ff2d6653f57af17`, deployment `dpl_9NqM3VYVR7H5K8gspnXhcDxQgz9P`; relevant quota/auth implementation is unchanged by source comparison. Stable Google preview alias now points to it; verified rehearsal target `dpl_8hoSuQ3YcnJAjgAPheHfk38yDjC1` remains available as the checked prior preview snapshot. Protected billing/providers/anonymous ownership smoke passed; checkout remains disabled. Existing conditional production authorization remains valid after all release gates pass.

The missing source-side preview build guard is now implemented and verified in `next.config.mjs`:12offline cases, TypeScript and production build exit0. Only the approved test project is accepted; checkout and demo worker must be disabled. This supersedes the earlier unsupported build-guard claim.

## Current scoped evidence

HOSTED-DEMO-WORKFLOW-20261228 (external acceptance task) — BLOCKED, not completed. Approved Google QA user baseline0portfolios/sessions; bothstock/crypto created1000virtualUSD, capturedIDs/session pairs, reloadcash persisted. Actual NVDAx andWrappedSOL quotes returned Fresh market quote unavailable; validquantity1stilldisabledSimulateBuy,0submissions/trades/orders/positions. Cryptohistory empty. Guardedsingletransactioncleanup restoredcapturedrows0acrossall11demo tables; QAuserpreserved andportfolio/sessioncounts0. Independentpre/post review passed. Successfultrade/P&L andprovider rootcause remain unverified; no syntheticprices/timestamps used. Evidence/cleanupSQL: external hosted-demo-workflow-current.json and hosted-demo-cleanup-20261228.sql. No VERIFIED task marker or full release claim.


PREVIEW-POST-ROLLBACK-GOOGLE-20261228 (external browser task) — Протестовано; Виконано (VERIFIED). On restored d11b62a stablepreview:existing approved Google session observed, actualsignout→Googleaccountchooser→approvedaccountcallback→settings→reload passed. Email/methodgoogle,Free/defaultproviderprofile retained; profile not changed. Temporarytabclosed,user tabs untouched,no codes/cookies/credentials retained. CUA returns UI outcomes, not shell exits; scope assertions/read-only evidence review exit0. Does not prove session while rollback snapshot active,current localcandidate,two-user or demo trades. External preview-post-rollback-google-current.json stores observations/local evidence commit.


PREVIEW-ROLLBACK-HTTP-20261228 (external operations task) — Протестовано; Виконано (VERIFIED). Existing isolated stable preview alias9Nq(d11b62a)→8ho(56dbf74)→9Nq; fresh mapping guards and finally restore. Both phases passed billing200/disabled,providers200/stableGooglecallback,anonymousdemo401 and distinct CSS build markers. Initial restored CSS smoke failed; later cache-busted and bounded plain probes passed. Root cause unknown; cache/propagation only suspected. Manifest assertions/source equivalence exit0; independent pre/post review passed. Production61d/dpl6m READY unchanged. No actual OAuth/current local candidate/DB/production rollback claim. External preview-rollback-http-current.json holds per-phase evidence/recovery rule and local commit.


CONVERSION-EVENTS-20261228 — Протестовано; Виконано (VERIFIED). Existing GA gets fixed public sign-in intent,quote-ready and server-verified payment observations. No IDs/signatures/reference/amount sent; bounded per-page dedupe and failure isolation. Unit/TypeScript/final production build/diff checks exit0;28actual compiled client browser cases390/1365px both themes exit0 with fully mocked APIs and external requests aborted. Initial missing-event baseline and font-isolation/navigation-fixture failures are recorded. Independent review passed. DNT/GPC affect new funnel events only, not existing pageviews/script loading; wallet intent/quote-ready are helper+review covered. No real GA delivery or financial-ledger claim. See CONVERSION_TRACKING.md and external conversion-events-current.json. PREVIEW-001 remains BLOCKED. This new reviewed task is not yet imported into the paused CLI state; a fresh checkpoint plan after authorized cache cleanup is required before resume.


CURRENT-APPLICATION-BUILD-20261227 (external verification task) — Протестовано; Виконано (VERIFIED). Committed source e87df7c exported to C staging:610files exactly match the commit-tagged Git ZIP; Windows CRLF conversion explains two initial comparison failures (recorded). Production build exit0,49static pages, embedded/explicit TypeScript0, existing route inventory0(110routes), metadata0 and11Smart Money provider-failure regressions0. Provider fetch/HTTP/HTTPS and background workers blocked by verification harness, credentials removed; guard assertions0. This is not an OS-level network sandbox. Independent read-only review passed.27standalone trace omissions caused by dependency junction remain: portability and hosted final build are not verified. External current-application-build-task.json records commands/exits/limits and local evidence commit.


RUNNER-STATE-ADOPTION-20261227 (external operations task) — Протестовано; Виконано (VERIFIED). Fresh reviewed plan82e65ea applied29terminal transitions under both locks (exit0). Exact content-addressed backup, unchanged globals/pause/old attempts/counters and58VERIFIED(including pilot)/7BLOCKED/0READY/0RUNNING verified. Runner.load preserved all adopted items; only existing non-adopted BLOCKED evidence/reason refresh in memory. An initial overbroad equality assertion exit1 is retained with diagnosis; corrected invariants exit0 and independent post-review confirmed results. Service inactive(exit3)/disabled(exit1), no cloud calls. External runner-state-adoption-current.json records plan/backup/local evidence commit; report.md refreshed with historical-pause annotation. Main table counts exclude pilot and this separate operations receipt.


RUNNER-CHECKPOINT-SYNC-20261227 — Протестовано; Виконано (VERIFIED). New offline plan/apply utility pins identity/HEAD/state/queue, accepts committed terminal checkpoints, uses both existing locks and exact backup, preserves pause/retries/attempts. Runner.load no longer resets explicitly adopted empty-attempt checkpoints.8new tests and6existing runner tests exit0; TypeScript/diff checks exit0. Independent review passed. Actual28-transition dry-run left state unchanged; real adoption requires a fresh reviewed plan after commit. No service/cloud calls. External runner-checkpoint-sync-current.json records local commit.


INTEGRATION-CHECKPOINT-SYNC-20261227 — Протестовано; Виконано (VERIFIED). Owned release/production-ready worktree fast-forwarded from d1b07d0 to reviewed source342361a;6offline runner tests exit0. Persisted state SHA256 unchanged; service remains inactive(exit3)/disabled(exit1). Independent read-only review passed. Final docs checkpoint/readback is recorded in external integration-checkpoint-sync-current.json. Original user checkout unchanged by these operations. This is source synchronization, not state reconciliation or permission to resume cloud work.


SMART-MONEY-UI-STATES-20261227 — Протестовано; Виконано (VERIFIED). Source-equivalent client artifact replay passed16scenarios at390/1365px in both themes:directory failure,activity429,recorded successful empty activity,unavailable CoinGecko fallback. Source/identity warnings and Not reported metrics stay visible; failures do not masquerade as empty data. No runtime errors/page overflow. Retry presence only (not click/recovery). Browser/TypeScript/diff/scoped source checks exit0; independent review passed. No listener/provider network. External smart-money-ui-states-current.json records fixture hash/commit. This does not verify current hosted API patches, financial accuracy or completeness; MARKET-001 remains BLOCKED.


MONITOR-MANUAL-STOP-20261227 — Протестовано; Виконано (VERIFIED). Source-equivalent deployed client HTML+20JS/CSS assets replayed through Playwright route fulfillment with no listener/network fallback.52recovery scenarios exit0 across390/1365px and standard/orange, including manual Stop cancelling cooldown/polling. TypeScript/diff/source-equivalence checks exit0; independent read-only review passed. Fixture SHA256 and local commit are in external monitor-manual-stop-current.json. The earlier raw server startup rejection remains historical evidence and was not retried. This does not certify hosted server APIs or providers.


Hosted MARKET-001 partial observation: protected READY source d11b62a returned directory200 (20public-label/identity-unverified wallets), first-wallet metrics200 with explicit Subglow/Kolscan attribution, and latest activity200 (59raw transactions,0matching activities,1page).90d metrics remain null. Sanitized external receipt: smart-money-hosted-availability-current.json. This does not certify source-reported financial figures, current local patches or full hosted responsive/error acceptance; MARKET-001 remains BLOCKED.


SMART-MONEY-ERROR-SAFETY-20261227 — Протестовано; Виконано (VERIFIED). Four API routes now return fixed error text and safe structured logs instead of raw upstream messages. Baseline test exposed a synthetic URL/key marker (exit1);11mocked RPC/network/429/no-data scenarios now pass (exit0). Existing parser tests, TypeScript and diff checks exit0; independent read-only review passed. Real provider coverage, completeness and financial metrics remain unverified. Commit hash is in the external receipt.


METADATA-CONFIG-ERROR-20261227 — Протестовано; Виконано (VERIFIED). Missing Helius credentials now return truthful configuration-unavailable503 instead of fabricated rate-limit500. Baseline regression exit1; after fix targeted tests, TypeScript and diff checks exit0. No Helius request when key is absent. Independent review passed. API-only acceptance: existing Monitor UI does not render this metadata error text. Commit hash is in the external receipt.


METADATA-RPC-ERROR-20261227 — Протестовано; Виконано (VERIFIED). A mocked HTTP200 Helius JSON-RPC rejection reproduced incorrect404 (test exit1); focused fix returns sanitized502. Targeted provider regression, TypeScript and diff checks exit0; independent read-only review passed. CoinGecko fallback and empty-result404 remain covered. This is not real-provider acceptance or exhaustive RPC classification. Local commit hash is recorded in the external receipt.


| Scope | Evidence and limits |
|---|---|
| Monitor access, shared quotas and failure cleanup | Current access14tests and disposable PostgreSQL distributed quota suite exit0; history cache/cursor/cooldown suite exit0. A bounded real Helius history request returned HTTP200 and one dated transaction. Current protected source 4baf4ae also passed hosted quota admission/exhaustion: Free/account/shared denials, one real history reservation100credits with visible provider response, automatic terminal stop. Cleanup restored grant0/synthetic0, retaining actual100credits. Full market coverage remains unverified. |
| Hosted Google and settings | Current candidate clean Google signout/relogin passed with the approved test account. Custom name survived reload and relogin; exact original provider-default override restored and reloaded. Account/profile/callback local tests and TypeScript exit 0. Full hosted two-user isolation remains separate. |
| Authentication and ownership | Current local Google callback mapping, personal ownership and demo order suites exit0 in disposable PostgreSQL. Actual local HTTP wallet sessions/two-user ownership/reset/export checks exit0. Hosted two-account release acceptance remains open. |
| Payment and entitlements | Isolated mocked billing HTTP suite exit0: pricing, transfers, settlement/replay, expiry and access. No real funds moved. |
| Portfolio import | `ff7f164` fixes lost success receipt after holdings refresh. Unit/import HTTP and four390/1365px standard/orange browser cases exit0, including full/partial import, synthetic totals, preserved receipt and budget. Independent review found no concrete defects. |
| Populated account allocation and P&L | `4453e77`: actual local SSR `/account` uses owned positions and three persisted synthetic valuations. Four390/1365px standard/orange cases exit0: held-stock shares, keyboard interaction, cash/positions mode, positive/negative P&L paths,24h/7d data table, no page overflow/runtime errors. Immediate-count test race diagnosed and corrected with state-based waiting. Does not certify logos/tooltips or real-provider valuations. |
| Footer community links | Exact user Discord invite and locally bundled service icons added; all seven service icons use neutral grayscale per user correction. Targeted regression, TypeScript and isolated SSR/footer CSS browser matrix 390/1365px x both themes exit 0; icons decode, focus visible, no overflow. Final short-link destination and unchanged landscape hydration excluded. |
| Other account UI | Existing settings and demo table/history browser fixtures exit0 across390/1365px and both themes. Separate metadata/logo assertions passed earlier. |
| Build and TypeScript | Latest product patch production build exit0 in fully C-staged source; explicit TypeScript exit0 after each scoped task. The dependency junction leaves27out-of-root standalone trace omissions: this is not proof of a portable standalone package. D drive remains nearly full. |
| Runner and supervision |11offline tests exit0: authentication/usage pauses, structured reset, duplicate lock, crash/descendant cleanup and PostgreSQL fixture guards. Real temporary systemd service exits77, restarts once and resumes its checkpoint, final exit0. No cloud/model calls needed. |

The original checkout is preserved. Verification source lives in the isolated `release/account-dashboard-refresh` worktree; external receipts remain in `D:/Projects/TokenMonitor-release-state`. Main release service is inactive/dead and disabled at the documented HOLD. The external runner state belongs to D:/Projects/TokenMonitor-release, now source-synchronized by fast-forward. Do not load it against the account worktree or silently rewrite its identity. Reviewed terminal checkpoints are now explicitly adopted with backup; keep the existing pause until HOLD dependencies are resolved. [Operations and start/stop/pause/resume/status commands](README.md#linux-supervision) remain available.

## Open gates

| Gate | Remaining dependency |
|---|---|
| PREVIEW-EMPTY-QUARANTINE-20261227 | Vercel requires an existing branch; exact quarantine-ref attempt rejected without changes. No new branch created. Same underlying placeholder cleanup dependency. |
| PREVIEW-SCOPE-REPAIR-20261227 | Original scopes restored; sensitive Development placeholders cannot be renamed, and future release-branch builds require separate test credentials. |
| MARKET-001 | Current candidate full real-provider acceptance, Smart Money coverage and provider failure states. Helius Free uses history; enhanced subscription is unsupported and unnecessary for the chosen policy. |
| MONITOR-MANUAL-STOP-20261227 | VERIFIED by source-equivalent client artifact replay:52recovery scenarios,390/1365px and both themes. No server startup or provider calls. This gate is closed; server/API gates remain separate. |
| MONITOR-QUOTA-001 | MARKET-001 remains open; PREVIEW-004 hosted quota and local implementation children are VERIFIED. |
| ACCOUNT-DEMO-RELEASE-001 | Current hosted account/ownership/UI acceptance and environment-scope repair. Local populated charts and HTTP import now pass. |
| PREVIEW-001 | Existing preview HTTP rollback/restoration VERIFIED; actual GA receipt, monitoring delivery and authenticated/current-candidate rollback remain open. |
| SIGNAL-002 | Approved continuously running worker/provider and a real seven-day observation. |
| DEPENDENCIES-001 | Validated holder/issuance feeds, licensed benchmarks, approved external delivery and AI dependencies. |

Preview scope correction: four original write-only secret records are restored to their original preview-auth branch without value/type/target changes. Production env metadata is unchanged. Four known empty Development placeholders remain: Vercel rejects renaming Sensitive variables (400 BAD_REQUEST); no deletion, type downgrade or value replacement was attempted. An atomic attempt to move the known-empty clones to a nonexistent quarantine ref was also rejected (400: branch not found); no fallback branch/deployment or wider scope was created, and readback confirmed no clone/production changes. New release/account-dashboard-refresh builds must wait until separate test credentials are provisioned directly. The existing READY deployment retains its approved snapshot and billing/providers smoke still passes. See PREVIEW-SCOPE-REPAIR-20261227 (BLOCKED) and its verified restoration child.

PREVIEW-004 is now VERIFIED; its missing-key blocker is superseded by the current hosted evidence. Next recommended work: isolate remaining empty placeholders, provision durable release-preview test credentials and finish MARKET-001 coverage/failure acceptance. Original preview-auth scopes are restored. Manual Stop is now VERIFIED through public client artifact replay, without retrying the previously rejected server startup. No provider upgrade, credit purchase or new service is approved.

## Model usage and rollback

Current regression work uses deterministic local tools. One independent read-only review agent reviewed each implementation/test diff; its tool did not expose the exact model ID or token usage. No unsupported model assignment or remaining quota is inferred. Astra was not invoked. The runner discovers exact configured model IDs through the installed CLI and requires saved ChatGPT authentication; discovery must be refreshed on an authorized cloud run. Never pass API keys or substitute unavailable models silently.

Before rollout, re-read production alias, source, billing configuration and migration compatibility. Preserve orders and entitlements. If the candidate fails, restore the recorded known-good production deployment and run read-only route/auth/billing smoke. A configuration edit alone does not change the served build; checkout suspension requires a separately verified checkout-disabled build. Reconcile affected payments and access before reopening checkout. Do not roll back database data or testing fixtures into production.
