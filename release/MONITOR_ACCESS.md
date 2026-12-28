# Live Monitor verification and selected paid access

## Observed provider behavior

The current production key supports Helius transaction history. The bounded history probe returned HTTP 200 and 34 parsed transactions. The transaction subscription was rejected. A successful history request does not establish access to every Helius method.

The configured `wss://mainnet.helius-rpc.com` endpoint agrees with the current [Helius WebSocket documentation](https://www.helius.dev/docs/rpc/websocket). Helius documents `transactionSubscribe` as a Developer, Business or Professional feature. The app hides the upstream error details, so a plan restriction is a possible cause rather than a confirmed diagnosis for this key. The current [method documentation](https://www.helius.dev/docs/rpc/websocket/transaction-subscribe) also recommends `maxSupportedTransactionVersion: 1` for v1 coverage. The app currently sends 0, so full version coverage requires a separate parser compatibility check.

The UI falls back to the latest 100 Helius history transactions every 10 seconds, labels the subscription as unavailable, and warns about possible gaps during busy periods. This is useful monitoring with delayed polling, without a verified live WebSocket subscription.

## Existing access and cost exposure

The earlier deployed comparison specification includes Live Monitor on Free, Standard and Premium. In the production baseline, `app/api/stream/route.ts` and `app/api/transactions/route.ts` use the shared server key without a membership check; the local release branch now checks membership. Every stream request creates a separate upstream connection. Restricting a page or hiding a button would leave those API routes accessible.

Helius documents connection and streamed-data credit metering. Background polling also consumes provider requests. A paid subscription by itself does not cap per-account usage or protect the shared provider budget.

## Selected policy for local implementation

Latest verified policy: the user confirmed Helius Free and allocated 900,000 credits over rolling 31 days to shared Monitor history, superseding 500,000. Shared server keys now default to history mode (`14514f8`); the unsupported enhanced subscription is not attempted. Shared enhanced mode is an explicit operator opt-in and is not the selected Free release mode. Own keys keep their existing path. The current production deployment still uses the earlier code.

Quota implementation `bc77477` reserves 100 credits conservatively for each admitted legacy history cache miss, with a default 3,000-credit rolling 24-hour account cap, cross-instance PostgreSQL admission and one shared raw page per API interaction. Cache hits/coalesced results are not charged again. Errors and expired admissions can retain reservations, so this is not an exact provider bill. It covers the shared Monitor workload only. Quota UI `0cd1bfc` stops terminal denials and honors cooldowns; 148 browser scenarios and independent review pass.

The migration and900000/3000/history settings were applied only to isolated preview. Current reviewed applicationab2f1c6 resolves both critical and high dependency findings and passes30 final gate commands plus148 Monitor browser cases. Production release remains HOLD for the remaining hosted quota/provider/operational gates. No provider upgrade or additional credit purchase occurred.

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

Commit `2fd0866` established the initial membership gate; it did not establish quotas or active stream controls. The later verified quota and selected Free history policy are described above. Prices and production configuration remain unchanged. Enhanced shared streaming is outside that selected policy.

Task `STREAM-CLEANUP-001` now closes the upstream WebSocket and releases heartbeat/listener resources when an SSE body or reader is cancelled, including request abort races and late provider callbacks. Its six provider-fixture tests and existing access regression pass; independent Sol review approved task commit `32efc8e` (integrated as `ba56e2c`). This local cleanup is not deployed and does not impose shared usage limits or a stream lifetime.

Initial UI verification covered40 Chrome scenarios; the final high-remediation Next16 production build covers148, at390/1365px in both themes. Own-key browser fixtures simulate server acceptance; backend fixtures cover authorization separately. Current protected preview11308ad atdpl_8uJxTyAnR4MdkXu5USXkriSUowHJ is READY with checkout disabled. Hosted POST/wallet-session checks pass for anonymous, Free, Standard, Premium, grant, expiry, downgrade and removed user. Missing-key responses do not exercise quota admission; hosted quota verification remains open. Temporary fixtures are removed and access revoked. Production policy has not changed.
