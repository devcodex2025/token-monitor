# Critical dependency remediation — 2026-12-26

The reviewed application source is `493fb94` (task `1e47582`). Production has not been updated.

| Package | Before | Verified replacement |
|---|---|---|
| Next.js | 14.2.35 | 16.5.3 |
| next-auth | 4.24.11 | 4.24.15 |
| protobufjs | 7.4.0 / 7.5.5 | 7.6.6, same-major override |
| axios | 1.13.2 | 1.23.0 |
| sharp | 0.34.5 | 0.35.6 |
| ws | 8.18.3 | 8.23.4 |

The production dependency audit changed from **3 critical / 41 high** to **0 critical / 31 high / 68 moderate / 12 low**. These are npm dependency findings, not an application exploitability assessment. No audit suppression, forced downgrade or `audit fix --force` was used. The remaining findings are preserved in external `security-remaining-high.json`; full production readiness is still HOLD.

Next.js 16 requires async request parameters and cookie access, so the security update includes the required route/page adaptations. Existing client components receive resolved parameters. The embed widget was moved to a client component without changing its content. Immediate stock-cache invalidation is preserved. The existing Webpack setup is retained with explicit flags; tracing exclusions use the supported top-level option. Type checking remains strict without a build-error bypass.

Both manifests require Node `22.x`; verification used Node 22.24.0. React 18 remains supported by the selected Next.js and NextAuth versions, but Next.js warns that it will be removed in version 17. The `lint` compatibility command now invokes TypeScript checking, not ESLint.

Dependencies were installed physically in the isolated security worktree. The first install was stopped before the user-configured D-drive npm cache exhausted its space; retry used a dedicated C-drive cache. Global npm settings and the original checkout were preserved. The incomplete old shared dependency directory is not the verified dependency source.

## Verification

- Fresh `npm ci --ignore-scripts`, followed by an actual `npm audit --omit=dev --json`: zero critical findings. Audit exit 1 remains expected because non-critical findings remain.
- All **30** final gate commands passed: logic, disposable PostgreSQL, TypeScript, production build, **109** routes, physical standalone packaging/sharp, mocked billing/pricing browser checks, real local HTTP wallet sessions and ownership, Radar/browser, and offline runner recovery tests.
- All **148** Monitor browser cases passed on the Next.js 16 production build at 390/1365px in both themes.
- The patched protobuf codec round-trip passed. This does not certify Trezor hardware interoperability.
- Independent read-only Sol review approved the dependency graph, necessary migration and preserved authentication/ownership checks. The Node declaration correction was re-reviewed before commit.

External receipts: `security-final-gate.json`, `security-deps-final-audit.json`, `SECURITY-DEPS-001-*`, and `security-next-context-*.log` in the release state directory. Initial failed compatibility/environment checks remain recorded. Live provider access, real payments and production infrastructure were not certified by these local tests.
