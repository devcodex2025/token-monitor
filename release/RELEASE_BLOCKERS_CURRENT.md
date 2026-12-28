# Current release dependencies

Evidence reconciliation: 2026-12-28. This supplements the historical queue;
it does not replace acceptance criteria or mark the product complete.

The main queue has 58 VERIFIED and 7 BLOCKED checkpoints, excluding the verified
pilot. Initial `status` fields are execution fallbacks; use `checkpoint_status`
for that snapshot. New scoped fixes have separate external receipts.

| Gate | Current evidence | Required next evidence |
|---|---|---|
| MARKET-001 / MONITOR-QUOTA-001 | Helius Free history selected; 900000 rolling31day shared and 3000 rolling24hour account limits; hosted quota child verified at 4baf4ae. Historical real history and UI checks retained. | Full current-source provider/failure/UI acceptance at 390/1365px, both themes. No enhanced WebSocket or plan upgrade required for selected history scope. |
| ACCOUNT-DEMO-RELEASE-001 | One real hosted crypto paper buy, ledger/persistence and guarded cleanup verified. Current local f02501d API integration passed 43 tests across 10 files. | Current hosted Google/wallet/two-account ownership, tokenized-stock trading, stable valuation/PnL, populated charts and final browser acceptance. |
| Current preview browser | 4ac0aa4 / dpl_3Czr6G9DRmzs8LC4jDHp1oY2AKnr READY; anonymous401, disabled billing and callback smoke passed. Browser inventory had no browsers/apps and unavailable host. | Browser host restored, approved QA Google profile/settings reload on exact current source; no inferred pass from older deployments. |
| CoinGecko preview capacity | Actual public429 observed in hosted positions/analytics. Existing Demo key reported by user; no preview key transferred. | Explicit approval of sensitive COINGECKO_DEMO_API_KEY for Preview/preview-auth, or direct user provisioning; then actual freshness/capacity acceptance. No fabricated prices or relaxed 60-second execution freshness. |
| PREVIEW-001 | Actual preview rollback/relogin child verified historically; production baseline retained. | Real analytics property receipt, monitoring delivery, current full release/rollback acceptance and authorized rollout after gates pass. |
| SIGNAL-002 | Local horizons and report behavior tested. | Approved continuously running provider-backed seven-day observation with gap evidence. |
| DEPENDENCIES-001 | Unsupported provider-backed features remain deferred. | Validated issuance/holder feeds, licensed benchmarks, external delivery and approved AI dependencies. |
| Preview environment cleanup | Four original preview-auth scopes restored; four empty Development placeholders unchanged. Vercel rejected rename/quarantine operations. | Authorized supported removal/provisioning path. No deletion or scope-broadening workaround. |

Latest local application content: f02501d; integration evidence commit1d32692.
These recent history/cancellation changes are not deployed in current4ac0aa4.
Production remains READY at61d04448dfba6fa69deadb1363450fff5ff8a9ec,
dpl_6mMgp8NN14ghFgsPKB2YddGMxB5S; release decision **HOLD**.
Immediate previous preview deployment3sLov/d4a7eea remains the rollback target;
its own current browser gate is blocked, not an independently accepted release.
Never merge the preview-only vercel.json guard into production.

Runner read-only check: `systemctl --user show token-monitor-release.service
--property=ActiveState --property=SubState --property=UnitFileState
--property=MainPID` through WSL exited0: inactive/dead/disabled/PID0.
External state has `current:null`, external_dependency pause and the owned
`D:\Projects\TokenMonitor-release` integration identity. No worker was resumed,
state identity rewritten, quota cleared or cloud request started by this audit.
Start/stop/pause/resume/status commands remain in [README](README.md#linux-supervision).

Model identifiers/token counts for these manual scoped tasks are unavailable;
independent read-only review is recorded in each receipt. No invented model
aliases or Astra escalation approval is implied.

The follow-on epic is now IN_PROGRESS: AI-PORTFOLIO-SKILL-001 is locally
VERIFIED; Jupiter/hosted Skill-import/15-second promo remain unimplemented. Do not omit it from the full roadmap.

The external account queue now references recent scoped receipts and proposes
the actual missing hosted checks, rather than repeating completed PostgreSQL
prerequisites. Its parent remains BLOCKED. External queue/config artifacts have
no applicable Git commit; this repository audit is committed separately.
