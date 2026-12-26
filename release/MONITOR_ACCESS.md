# Live Monitor verification and selected paid access

## Observed provider behavior

The current production key supports Helius transaction history. The bounded history probe returned HTTP 200 and 34 parsed transactions. The transaction subscription was rejected. A successful history request does not establish access to every Helius method.

The configured `wss://mainnet.helius-rpc.com` endpoint agrees with the current [Helius WebSocket documentation](https://www.helius.dev/docs/rpc/websocket). Helius documents `transactionSubscribe` as a Developer, Business or Professional feature. The app hides the upstream error details, so a plan restriction is a possible cause rather than a confirmed diagnosis for this key. The current [method documentation](https://www.helius.dev/docs/rpc/websocket/transaction-subscribe) also recommends `maxSupportedTransactionVersion: 1` for v1 coverage. The app currently sends 0, so full version coverage requires a separate parser compatibility check.

The UI falls back to the latest 100 Helius history transactions every 10 seconds, labels the subscription as unavailable, and warns about possible gaps during busy periods. This is useful monitoring with delayed polling, without a verified live WebSocket subscription.

## Existing access and cost exposure

The earlier deployed comparison specification includes Live Monitor on Free, Standard and Premium. In the production baseline, `app/api/stream/route.ts` and `app/api/transactions/route.ts` use the shared server key without a membership check; the local release branch now checks membership. Every stream request creates a separate upstream connection. Restricting a page or hiding a button would leave those API routes accessible.

Helius documents connection and streamed-data credit metering. Background polling also consumes provider requests. A paid subscription by itself does not cap per-account usage or protect the shared provider budget.

## Selected policy for local implementation

Include monitoring funded by the server key in Standard and Premium. Free users keep the public monitor description and an upgrade path. Preserve the existing prices pending actual provider cost measurements. Do not promise working WebSocket streaming until provider acceptance and actual transaction delivery pass.

Free users retain the existing own-key cookie path. That path consumes their own provider quota. The local server access gate now enforces the distinction for stream and history requests. The UI is now independently reviewed and fixture-verified in commit `2b2fd16` (integrated as `7b612a1`); remaining usage controls require their own verification. Production still uses the previously deployed policy.

Implement the selected policy as one scoped task, with these acceptance checks:

- Check the existing server-side membership before using the server key in both streaming and history routes. Cover anonymous, Free, Standard, Premium, grant, expired and downgraded accounts.
- Deny unauthorized requests before any upstream call, including direct API requests. Keep paid grants consistent with the existing entitlement system. Fail closed when membership lookup is unavailable.
- Establish a measured per-account and shared-provider budget, stream duration, concurrent-connection limit and history pagination bound. Enforce shared limits across server instances. Avoid new paid infrastructure without approval.
- Revalidate entitlement during bounded streams so expiry and cancellation cannot leave unlimited access open.
- Prevent the UI from retrying access-denied responses every 10 seconds. Present sign-in, upgrade, quota and provider-unavailable states distinctly.
- Keep keys out of URLs exposed to the browser, logs, screenshots and analytics. Review the user-key cookie separately if that option remains supported.
- Verify both themes at 390px and 1365px. Test ownership and membership with disposable local PostgreSQL and provider fixtures. Use isolated mocked billing only.
- Update the pricing comparison and feature specification together with the enforced behavior. Do not change production access until a verified preview is reviewed and production deployment is authorized.

Commit `2fd0866` adds the locally verified server-key membership gate. Prices and production configuration remain unchanged. Per-account/shared quotas, bounded stream lifetime and revalidation remain open controls. Passing this focused access gate does not establish those protections.

Task `STREAM-CLEANUP-001` now closes the upstream WebSocket and releases heartbeat/listener resources when an SSE body or reader is cancelled, including request abort races and late provider callbacks. Its six provider-fixture tests and existing access regression pass; independent Sol review approved task commit `32efc8e` (integrated as `ba56e2c`). This local cleanup is not deployed and does not impose shared usage limits or a stream lifetime.

UI verification covers 40 Chrome scenarios at 390px and 1365px in both themes, including initial denial, revoked polling/pagination access, own-key persistence order and pricing. The own-key browser fixture simulates server acceptance; resolver authorization is covered separately by the backend fixture suite. A protected isolated preview of these changes is READY at source `574eab7`; anonymous stream denial, disabled checkout and pricing pass hosted GET checks. Updated hosted POST and signed-in checks remain open. Production policy has not changed.
