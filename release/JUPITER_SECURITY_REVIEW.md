# Jupiter security review

2026-12-29. Reviewed application source through42b2c2f. Decision: **HOLD**.
The requested bounded audit was performed, but the overall security gate is
BLOCKED; no claim that all security checks passed or the product is production-ready.

| Finding | Severity | Outcome |
|---|---|---|
| Stale cross-tab receipt check can erase a newer receipt | P2 | Fixed and VERIFIED in3aad4e0; common WebLock and compare-delete |
| Malformed browser storage receipt can crash rendering | P3 | Fixed and VERIFIED in3aad4e0; bounded schema before rendering, uncertain storage preserved |
| Dropped setup transaction blocks setup forever | P2 | Fixed and VERIFIED in42b2c2f; explicit expiry reconciliation without resending |
| Locked dependencies | npm moderate |21dependency entries remain;0high,0critical; audit exit1 |
| Swap instruction semantics/fee enforcement | Existing release gate | Still incomplete; not a newly demonstrated exploit. No buy endpoint; candidate canSign:false and feeApplicationVerified:false |

Independent read-only adversarial review found no concrete Critical/High
fund-theft path in the inspected Jupiter/setup code. This is not proof of
absence and is not a full penetration test or whole-application certification.

## Verified checks

- Final49combined Jupiter/receipt unit regressions passed, exit0. Includes wrong
  fee mint/authority/token program, dust/u64 bounds, stale/forged preparations,
  quote tampering, extra signers, malformed instructions, provider failures,
  expiry, duplicate submission and persistence-before-send.
- Final56browser scenarios passed, exit0, at390/1365px in both themes. Includes
  a second-tab lock probe, preservation of a newer receipt during stale async
  work, malformed storage, reload, manual expiry recovery and unexpired hold.
  Actual panel/flow code is bundled; wallet/RPC and unused provider hooks are mocked.
-14auth/ownership/cancellation/history regressions passed in disposable loopback
  PostgreSQL, exit0. Tests cover nonce replay, wrong-user operations, cross-site
  mutation rejection, rollback and concurrent cancellation. No production DB used.
-12preview isolation cases passed, exit0. Typegen, TypeScript and diff checks
  passed, exit0. Existing actual hosted billing evidence was not rerun here;
  no replacement local HTTP server was started.

The receipt recovery gate requires finalized height beyond the stored lifetime,
blockhash inactive at BOTH finalized and confirmed, a repeated absent signature
status and current validated account state. Processed failures stay pending.
Existing accounts are distinguished from confirmation of the stored signature.
There is no automatic prepare/sign/resend. This does not authenticate an
arbitrarily replaced client-side receipt or prove actual fee-account creation.

## Dependency findings

`npm audit --package-lock-only --json` returned1. The21moderate entries include
propagated dependency warnings, not21unique vulnerabilities. Root advisories:

| Package | Advisory references | Next action |
|---|---|---|
| postcss-selector-parser | [CPU/recursion](https://github.com/advisories/GHSA-67xj-gfww-g738) | Validate a compatible patched version and build artifacts |
| stream-json | [Prototype pollution](https://github.com/advisories/GHSA-mjw6-4jj6-33hc), nested-input/JSONC CPU advisories | Review jayson/web3 dependency path and compatible patch; no blind major override |
| uuid | [Buffer bounds](https://github.com/advisories/GHSA-w5hq-g745-h8pq) | Review actual v3/v5/v6 buffer usage and compatible dependency update |

The lockfile audit does not verify installed production artifacts, reachability
or exploitation. No force upgrade, advisory suppression or dependency purchase
was performed. Full JSON and lockfile SHA256 are retained in the external receipt.

## Secret and environment scope

A scoped filename-only pattern search found no GitHub/OpenAI-like tokens or PEM
private-key markers in app,components,lib,release,tests,.agents (rg exit1 means
no matches). Tracked env/key/database-name search matched only.env.example and
.env.local.example. This is not a complete secret scan or Git-history audit.
No credentials were printed/copied, real wallet signed, transaction submitted,
provider subscription purchased, or deployment performed by this audit. The
previous preview does NOT yet contain these two new security fixes. Production
was not changed. Before any later preview/production rollout, rebuild and verify
its exact source, provider/DB isolation and hosted wallet behavior.

## Evidence and remaining work

External `jupiter-security-audit-current.json` contains exact commands/exits;
`jupiter-security-npm-audit-current.json` is the dependency report and
`jupiter-security-final-unit-current.log` is the final49-test output. The two
VERIFIED fix receipts record their own red/green evidence and commit hashes.

Next: remediate or establish reviewed reachability for moderate dependencies;
complete semantic swap/fee instruction verification, trusted RPC account/ALT
checks, simulation and wallet-confirmed fee-account provisioning. Keep real
buying disabled until those gates pass. Rollback of local fixes is by their
isolated commits; no database migration/data rollback is involved.
