# Public funnel tracking

Uses the existing GA4 connection; no new provider, SDK, account or paid service.
`GoogleAnalytics` owns the sink. The existing preview disable/public-route
allowlist remains in force. No sink means the observation is discarded.

| Event | Parameters | Trigger |
|---|---|---|
| `sign_in_started` | `method`: `google` or `wallet` | Accepted sign-in button action; intent, not successful login/signup |
| `checkout_quote_ready` | `plan`: `standard`/`premium`; `period`: `monthly`/`annual` | Successful authenticated quote response |
| `checkout_payment_verified` | No product parameters | Successful `/api/billing` verification with a non-pending, non-failed account result |

GA destination and normalized public page/title are added by the existing
integration. Event builders copy only the allowlisted parameters. No email,
wallet, signature, receipt reference, user ID, query, mint or payment amount is
sent by these new events. Receipt references are kept in local module memory
only to dedupe within the current page lifetime. After256distinct references,
further observations are dropped instead of evicting old dedupe keys.

The sink checks the actual current path, public-route policy, existing
`ga-disable` flag, Do Not Track and Global Privacy Control. DNT/GPC here apply
to the **new funnel events**. This task does not change the existing page-view
effect, script-loading policy or site-wide consent behavior.

These are best-effort browser observations. Ad blockers, network failures and
closed pages can lose observations; a new page/device can observe the same
receipt again. They are not an exact revenue counter, membership ledger or
server receipt. Persisted, uniquely settled billing orders remain authoritative
for payments. No GA revenue/value metric is invented from the USDC-indexed
price of a TMR transfer.

## Verification and release limits

- `tests/verify_product_analytics.ts`: parameter allowlist, no configured sink,
  provider exceptions, invalid input, per-page dedupe and bounded capacity.
- `tests/verify_conversion_browser.mjs`: actual compiled pricing client at
  390/1365px in both themes, mocked verified/pending/failed billing responses,
  private path, DNT/GPC, Google intent, no runtime errors/page overflow. No
  wallet signing, payment preparation, funds or real OAuth occurs.
- Wallet intent and quote-ready are helper/unit and code-review covered;
  the browser suite does not exercise a connected-wallet quote flow.
- A fake local GA measurement ID is used only for the browser build. All
  browser external requests are aborted; `gtag` calls are captured locally.
  This is not evidence of receipt in the real GA property.

PREVIEW-001 remains BLOCKED until the existing property owner can inspect an
authorized event receipt/DebugView, review its event configuration and complete
the separate monitoring/rollback gates. No conversion marking or property
settings are changed by this patch. The preview remains analytics-disabled.
