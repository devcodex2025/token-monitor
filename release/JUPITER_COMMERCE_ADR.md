# Jupiter commerce MVP decision

2026-12-28. Feasibility research only; real buying remains disabled/unimplemented.
No API account was created, key copied, fee account initialized, wallet signed,
or transaction submitted. This ADR does not authorize those actions.

## Adapter decision

Use a small TypeScript adapter around Swap V2 **/build** for the fee-bearing MVP,
retaining the existing web3.js/wallet-adapter workflow. It gives control over
the fee token account and final transaction. Keep explicit transactionVersion=0
and verify returned instructions/accounts before wallet confirmation. Do not
silently adopt a future API default or migrate the whole SDK. The existing
read-only subscription pricing adapter is not a buy executor.

This choice trades managed landing and RFQ competition for transaction control.
It is conditional on verified fee configuration, RPC/simulation budget and the
full trading gate; no live implementation is claimed by this decision.

| Path | Routing / execution | Our fee model | MVP implication |
|---|---|---|---|
| /order + /execute | Multiple routers; assembled transaction and managed landing | referralAccount + referralFee, 50–255bps. Jupiter retains20% of integrator fee when active. | Less landing code, but referral setup/fee-mint accounts required. Missing receiving account can silently remove our fee. |
| /build | Metis instructions; self-assembled and simulated transaction | platformFeeBps + controlled SPL feeAccount; no Jupiter swap fee documented | Selected for explicit fee-account control. Network/rent/priority and AMM costs still exist; absence of Jupiter swap fee does not mean cost-free trading. |

Sources: [Swap overview](https://developers.jup.ag/docs/swap),
[Order/referral fees](https://developers.jup.ag/docs/swap/order-and-execute),
[Build](https://developers.jup.ag/docs/swap/build).

Model expected integrator revenue separately from user charges. For a referral
quote, the documented20% share is not proof of our eventual receipt. For /build,
show the integrator fee and its mint separately from network/rent/priority costs
and require actual confirmed fee-account credit before treating revenue as earned.
The user subsequently supplied recipient authority
`kUMEKAPv1rd2TtnxsJrTvtZ6LDdjK7bmKFF8HzwYi95` and requested uniform pricing.
The user subsequently approved50bps uniformly. Mint-specific receiving accounts
remain unconfigured/unverified; no revenue projection is established.
See [fee research](SWAP_FEE_BENCHMARK.md).

## Access and bounded route evidence

Keyless access currently documents0.5RPS; Free key access1RPS. Main buckets are
organisation-wide and shared across most APIs; execute has its own bucket.
Handle429 using reset metadata and bounded retries, never account/key rotation.
No paid plan is needed for the two read-only probes. A new free account/key still
requires the user's service approval if needed for production capacity.
[Rate limits](https://developers.jup.ag/docs/portal/rate-limits),
[Plans](https://developers.jup.ag/pricing).

External jupiter-readonly-routes-current.json records exactly2GET /order probes,
separated by2.1seconds, without taker or API key and with zero retries:

- SOL→USDC: HTTP200, matching mints, positive output, Metis, transaction absent.
- USDC→first existing demo-stocks-example mint: same observed result.

The second label comes from the repository example, not independent issuer
verification. This proves an instantaneous quoted route for one example token,
not all stocks, liquidity guarantees, transfer eligibility, fee collection,
simulation, or actual execution. No numeric price/output or financial return is
presented as an executed result. /build was not called without a user taker.

## Network and transaction compatibility

The inspected Swap reference exposes no devnet endpoint/cluster option; setup
examples use mainnet. Absence from those pages is not proof that devnet is
impossible. **Swap devnet support remains unverified**, so tests must be labeled
offline mocks/local simulation until authoritative support and routes exist.
Lend devnet documentation is a different product and cannot establish Swap
support. Do not send mainnet transactions to devnet or use real funds as a test.
[Order reference](https://developers.jup.ag/docs/api-reference/swap/order),
[Environment setup](https://developers.jup.ag/docs/get-started/environment-setup).

Order requests also need an explicit maxSupportedTransactionVersion=0 with this
SDK path. Returned v1 transactions must fail closed until separately supported;
wallet support and API defaults are distinct checks. /build instructions cannot
be submitted to /execute. Simulation, expiry and final confirmation must use
the chosen mainnet RPC only after the user approves the specific real action.

## Required decisions and next work

Before enabling JUPITER-QUOTE-FEES-001 / real buy, configure the allowed fee
mint/accounts; use the approved50bps,supplied authority and uniform plan policy
described in the fee research. Verify
the account's onchain mint/owner/token program, supported token extensions and
RPC budget. Account creation can require rent and signing; never initialize it
automatically. Production flags must fail closed when policy is absent.

Offline quote/transaction tampering, cancellation, expiry, wrong-wallet/cluster,
duplicate and partial-basket tests can be implemented without these accounts;
they cannot prove actual fee receipts or devnet execution. Keep demo accounting
unchanged. Publish the promo only after its demonstrated buying/live-tracking
capabilities and current account release gates pass.
