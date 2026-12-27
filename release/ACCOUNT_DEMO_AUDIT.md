# Account and demo portfolio release evidence

Baseline: `f1bd7be` (production `d5ab71b`). Updated 2026-12-27.
Requirements: FEATURE_MATRIX REQ-14/18/19, UI_UX_SPECIFICATION sections 10–13,
ACCOUNT_DEMO_PLAN, and the user's account/portfolio/table/logo request.

## Findings and completed changes

| Task | Baseline evidence | Change / acceptance evidence | Status |
|---|---|---|---|
| ACCOUNT-DEMO-AUDIT-001 | Settings returned UnavailableFeature; 390px portfolio overflow measured 528px; no holdings logos; process timer unreliable on serverless | Read-only source/route/test inventory; retained existing accounting, orders, pricing, import and testing framework | VERIFIED |
| ACCOUNT-DEMO-PROFILE-001 | No private profile endpoint or editable name | e8d14ff: owner-bound GET/PATCH, immutable identity/plan, strict Origin, Unicode validation, no-store responses; profile tests plus Google callback/wallet/ownership/plan regressions passed | VERIFIED locally; preview migration applied |
| ACCOUNT-DEMO-CABINET-001 | Missing settings and repetitive dashboard decoration | 9736c7d: persisted display name/reset, real membership, error/recovery states, compact dashboard; four 390/1365px/theme browser cases and real wallet-session profile save passed | VERIFIED locally |
| ACCOUNT-DEMO-LEDGER-001 | Existing implementation, not assumed complete | Existing demo portfolio/orders/metrics/freshness/import suites passed on disposable PostgreSQL; actual HTTP market trade conserved cash and persisted positions; cross-account denial and unavailable quote tested | VERIFIED locally |
| ACCOUNT-DEMO-PORTFOLIO-UI-001 | Page overflow, no asset identity, narrow holdings and eight repeated cards | 865a2e4: full-width semantic tables, local scrolling, stock/crypto logos with fallback, honest N/A values, private load cancellation; eight width/theme/history cases plus stock/missing-session cases passed | VERIFIED locally |
| ACCOUNT-DEMO-ORDERS-001 | Unreliable implicit background timer | 12d3230: explicit Check pending orders, real owner-scoped POST, disabled default timer; timer/API/privacy/idempotence tests and browser click→POST→expiry summary passed | VERIFIED locally, manual mode |
| ACCOUNT-DEMO-RELEASE-001 | Current feature not deployed | 30 regression commands passed, including TypeScript, build, billing/session/Radar HTTP tests and runner tests; additional end-to-end flow and review recorded externally | IN_PROGRESS: hosted acceptance and production release pending |

The user explicitly chose **manual order checks** on 2026-12-27. No scheduler,
cron, new paid service or continuous execution is configured. Pending orders
are checked when requested; execution with a closed browser is not promised.
`DEMO_ORDER_WORKER_ENABLED` defaults off; preview override is explicitly `0`.

## Evidence and limits

Actual argv, timestamps, exit codes and logs are in the persistent local state
directory `D:/Projects/TokenMonitor-release-state`:

- `account-release-gate.json`: 30 passing commands. The build receipt is reused
  only after matching all frozen product source hashes to the actual passing
  `build-account-complete` invocation; it is not represented as a second build.
- `account-demo-execution.json`: targeted UI, profile, ledger and HTTP attempts.
- `account-task-commits.json`, `account-preview-release.json`: exact source and
  isolated preview provenance.
- `logs/ACCOUNT-DEMO-*.out/.err` and `logs/ACCOUNT-RELEASE-GATE-*`: raw evidence.

Initial helper/dev/fixture failures are retained. The first full HTTP attempt
logged an assertion despite process exit 0 because Next installed an exception
handler; this attempt is **not accepted**. The DTO assertion was corrected,
failure exits hardened, and the complete flow rerun successfully. Independent
read-only review also required teardown failures to fail the test; the final
reviewed test prints success only after all cleanup has succeeded.

Synthetic quote/image fixtures run only in offline local tests. Hosted tests
must use the isolated preview database, clean up their own records and revoke
temporary preview access. No real funds or production test records are used.
Google callbacks are covered locally; a current hosted interactive Google
round trip must not be claimed without a corresponding receipt.

## Release and rollback

Apply the nullable additive `auth_user_profile_name` migration before deploying
new auth queries. Preview project: `pyqvwryeucvjcbfmczyd`; production project:
`oyyvypspbvhqdhsjglbq`. Verify runtime SELECT/UPDATE and no client grants.
Keep Helius history mode and the existing 900000 shared credit budget.

Prior production rollback target: `dpl_748Sn7cQRk6i7M2NuyAtHj5Dbydt` / `d5ab71b`.
On regression restore that application deployment and retain the nullable column
and user data. Do not drop profiles, portfolios or subscriptions during rollback.
The broader release's existing external blockers remain separate from this feature.
