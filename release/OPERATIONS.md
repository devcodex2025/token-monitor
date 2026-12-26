# Operational verification and remaining release gates

## Current checkpoint, 2026-12-26 19:05 UTC

Current applicationab2f1c6 has0critical/0high/20moderate after fresh installation, all30 gate commands and148 Monitor browser cases. Standalone billing includes the tested conversion replacement. Service dependency source now points to physical `C:/Users/karbi/AppData/Local/TokenMonitor-release-build/high-deps/node_modules`; its npm local-package link is expected and is bundled into the standalone handler. The service remains disabled/stopped; conditional production permission is retained. Preview11308ad is READY atdpl_8uJxTyAnR4MdkXu5USXkriSUowHJ; the same product source installed and built on Vercel. Production remains unchanged. [Current verification](VERIFICATION.md) records hosted checks and remaining gates.

## Previous dependency checkpoint (historical)

Reviewed application493fb94 resolves the critical dependency findings: audit0critical/31high, actual exit1 retained. All30 final gate commands and148 Monitor browser cases pass on Next16/Node22. The dependency source is a physical installation at `C:/Users/karbi/AppData/Local/TokenMonitor-release-build/security-deps/node_modules`; systemd service.env now points there. The service remains stopped. State/checkpoints/logs are persisted; no cloud retries are running. Do not remove that worktree while the service references it.

Protected preview69cf443 is READY at `dpl_2JpHQ1EwwabwswcDksNbHLoLkHAE`; only preview-auth was pushed. Actual wallet sessions cover all paid-access states, checkout is disabled, and fixture users/orders/grants/nonces have zero remaining rows. Temporary access was revoked. Missing Helius key means hosted quota admission and live market delivery are not certified. Google interaction was not repeated on Next16. Production was rechecked unchanged at `dpl_FDmpY2gzZW6ukCGMkoXeH7TWcfat`, source6b422f0.

The earlier incomplete-build and critical-dependency stop below is historical and superseded. The current HOLD covers hosted quota/provider acceptance and remaining operational/external gates. High findings are resolved in the candidate;20moderate findings remain recorded separately. Conditional production authorization is retained; no repeat permission is needed after completion. [Current verification](VERIFICATION.md) and external state/report are authoritative.

Use the start/stop/pause/resume/status commands in [runner instructions](README.md#linux-supervision). During final checkpoint checks, WSL restarted the enabled service into activating while the state lock was held. No cloud worker ran. The owned user service is now disabled and stopped for this release HOLD. After resolving blockers and deliberately clearing the pause, restore supervision with `systemctl --user enable --now token-monitor-release.service`. Keep the common Git/state locks and saved ChatGPT login. Do not clear a safety pause solely to deploy an incomplete checklist. Windows must start WSL before the Linux user service can resume after host restart. Supervisor crash/restart and quota-pause simulations are already recorded; current offline checks still pass.

## Historical operational evidence

## Verified read-only smoke

`OPS-001` ran in its own worktree on 2026-12-26. The runner persisted actual exit codes and logs outside the repository.

| Command | Exit | Result |
|---|---:|---|
| `node tests/verify_deployed_app.mjs` | 0 | Production Google callback and wallet provider, PostgreSQL coverage query, anonymous portfolio/watchlist denial and six HTML pages passed. |
| `node node_modules/typescript/bin/tsc --noEmit --incremental false` | 0 | Type checking passed. |
| `git diff --check HEAD` | 0 | No whitespace errors or worktree mutations. |

Logs are `OPS-001-01-check-1`, `OPS-001-01-check-2` and `OPS-001-01-diff-check` under the external state directory's `logs` folder. Model usage for this task is zero.

## Bounded hosted observations

Authenticated Vercel connector GET requests checked the existing production billing endpoint and two protected preview endpoints. No account cookies, tokens or private user data are included here.

| Surface | Observed response | Interpretation |
|---|---|---|
| Production `/api/billing` | HTTP 200, checkout enabled, monthly reference prices 7/12 and annual 70/120 | Public configuration agrees with the pricing specification. Settlement remains fixture-tested. |
| Preview `/api/stream?token=So11111111111111111111111111111111111111112` | HTTP 200 SSE, connecting event followed by `needsApiKey: true` and `Helius API key not configured` | Actual provider-unavailable outcome, with no fabricated transaction data. |
| Preview `/api/smart-money/wallets` | HTTP 200, 20 of 20 candidates, `public-label-identity-unverified`, Solana mainnet RPC source | Directory source checks are available. Identity verification, metrics and trading outcomes are separate. |
| Preview runtime logs | Two info records for `/api/smart-money/wallets` at 06:15:23 UTC, deployment `dpl_CWL1yTJeLinnYZENYbPNzKwuLb5S` | Retrieval works. Node DEP0169 warns about a dependency's `url.parse()` usage. |
| Production runtime errors | No clusters in the queried preceding hour | A limited observation, without proof of alert delivery or future reliability. |

## Rollback procedure awaiting rehearsal

Update: production push/deployment is now conditionally authorized after completed work and tests; it has not run. The isolated preview alias and API rehearsal below has since passed. Interactive Google sign-in during the alias switch, conversion receipt and alert delivery remain separate gates.

Production changes are now conditionally authorized after completed work and tests. The earlier baseline `dpl_34anh24zYqNfFgseV9zgP6JPeHuM` is historical; the latest recorded baseline below is `dpl_FDmpY2gzZW6ukCGMkoXeH7TWcfat`, source `6b422f0`. Re-read the active production deployment immediately before a future rollout and save that baseline again.

1. Record the exact team, project, production deployment, source commit, configuration variable names and applied migration versions. Keep secret values in the existing secret manager.
2. Before release, establish that the previous build supports the resulting schema. Prefer forward-compatible migrations. Do not drop or replay payment or entitlement data to roll back application code.
3. In the isolated preview, rehearse switching to a known-good preview build with the same isolated database and current credentials. The platform/API switch and disabled-checkout checks now pass, with IDs recorded below. Interactive Google sign-in during that switch was not repeated. Do not restore a build containing the disabled OAuth secret.
4. With production authorization, restore the recorded known-good production deployment through the platform rollback workflow, then rerun the read-only smoke and billing configuration check.
5. If checkout needs pausing, an environment edit alone does not change an already built deployment. Use a separately verified deployment containing the intended checkout configuration, preserving existing orders and reconciliation access. Do not assume rollback disables checkout.
6. Verify alert delivery, reconcile affected orders and paid entitlements, and confirm how production auto-assignment will resume before the next release.

Conversion event receipt, monitoring alert delivery, live provider coverage and a seven-day continuous signal run remain unverified. No extra service, subscription, API credit or paid model was purchased.

## Live Monitor provider probe

On 2026-12-26 at approximately 07:06 UTC, one production token-info GET for the wrapped SOL mint returned HTTP 200 with complete name, symbol, image and decimals, source `coingecko-pro` and a fetch timestamp. This confirms that deployed metadata path for one mint, without proving other CoinGecko endpoints or plan entitlements.

One production SSE request, bounded to 12 seconds and canceled after its terminal event, returned a connecting event followed by `Helius rejected the transaction subscription. Check the provider plan and key.` No connected event was observed. The probe exited 0 after saving the result, which means evidence collection succeeded; the subscription itself failed. The actual configured Helius access must be confirmed before the monitor gate can pass. No replacement key, plan upgrade or credit purchase was attempted.

External evidence is saved as `market-live-metadata.json` and `market-live-stream.json`. Assertions against both files passed with exit 0. `MARKET-001` remains BLOCKED, and release totals remain 17 VERIFIED and 4 BLOCKED.

## Browser verification after key replacement

The new production deployment `dpl_FDmpY2gzZW6ukCGMkoXeH7TWcfat` still rejected the WebSocket subscription, but a bounded history request succeeded. Headless Chrome then verified the actual production monitor at 390px and 1365px in standard and orange themes. All four scenarios displayed the subscription-unavailable fallback, received HTTP 200 history data and a visible update timestamp, and had no horizontal overflow. The first scenario confirmed a second polling request, then no further requests during 11 seconds after Stop. Every scenario exercised Stop.

The initial browser probe exited 1 because it expected an obsolete timestamp label. The corrected probe used the current status panel's time element and exited 0. The external `verify-monitor-live.cjs`, `monitor-live-browser.json` and `logs/monitor-live-*.png` preserve the probe and results. These observations validate polling behavior rather than continuous WebSocket delivery. See [the proposed paid-access policy](MONITOR_ACCESS.md) for the server-key cost exposure and acceptance criteria before changing existing Free-plan access.

## Monitor release checkpoint

The fresh monitor UI commit `2b2fd16` is integrated as `7b612a1`. The local production build, 109-route inventory and standalone exclusion/sharp checks pass. The local dependency junction means this output is not a portable prebuilt deployment.

Only `preview-auth` was advanced, to `574eab7`; its hosted build is READY (`dpl_S351ynawYHFjTcXTNE1qTAqZCo8w`). The previous READY preview is `dpl_CWL1yTJeLinnYZENYbPNzKwuLb5S`, using the same isolated environment and replacement OAuth credentials. The preview isolation guard is unchanged. No rollback rehearsal was performed.

The latest production baseline was re-read before and after the preview: `dpl_FDmpY2gzZW6ukCGMkoXeH7TWcfat`, source `6b422f0`; it was unchanged. This supersedes the earlier production deployment ID recorded above. Re-read it again before any authorized rollout. Preview receipt evidence is in external `preview-monitor-verification.json`; hosted POST/signed-in checks are blocked by local CUA initialization, so PREVIEW-003 remains BLOCKED.

## Earlier checkpoint, superseded above

Final checkpoint: production remains unchanged and deployment is blocked. The shared quota code/UI are committed and verified, but source `0cd1bfc` has no successful fresh production build. The local Next dependency tree is incomplete (`Cannot find module './impl'`). A separate `npm audit --omit=dev --json` exited 1 with 3 critical package entries and 41 high findings. Per the user's Phase 6 safety-stop rule, state is paused with `kind=safety` and the release service is stopped. Do not clear the safety pause or release until remediation and the exact-source gate pass. Authorization to deploy after completion is retained; no repeat permission is needed.

Hosted POST and actual wallet-session checks now complete PREVIEW-003 for source `574eab7`; external `hosted-monitor-probe.json` records all access states. Isolated fixtures were fully removed (users/orders/grants/nonces counts zero); checkout remained disabled. A temporary share credential was revoked after the session.

Preview alias `token-monitor-2-git-preview-auth-starforce-digital.vercel.app` was switched from `dpl_S351ynawYHFjTcXTNE1qTAqZCo8w` to the safe previous `dpl_CWL1yTJeLinnYZENYbPNzKwuLb5S`, checked with checkout disabled, and restored to S351. The restored monitor denies anonymous access and exposes Google/wallet providers. Production remains `dpl_FDmpY2gzZW6ukCGMkoXeH7TWcfat`, source `6b422f0`. External `preview-rollback-rehearsal.json` records the platform/API evidence; interactive Google sign-in during this switch was not repeated.

The user approved 900,000 monthly shared Monitor credits on confirmed Helius Free, replacing 500,000. The planned PostgreSQL limiter reserves against rolling 31 days, with separate account/rate limits. This is a Monitor allocation, not a measurement of all existing usage on the provider account. No extra credits, provider plan or service was purchased.
