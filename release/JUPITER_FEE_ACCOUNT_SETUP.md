# Fee-account setup preparation

> RETIRED USER INTERFACE: the operator setup page and wallet controls were removed
> at the user's request. `/account/fee-setup` must return404. The material below
> is historical verification evidence, not an available application workflow.
> Commission configuration and the broader frontend-only migration are separate
> tasks; this removal does not change the existing50bps setting.

Status: unsigned preparation only. No token account was created; no wallet was
signed or transaction submitted. Real swap/fee collection remains blocked.

Approved mainnet authority and proposed payer:
`kUMEKAPv1rd2TtnxsJrTvtZ6LDdjK7bmKFF8HzwYi95`.

The reviewed helper prepares exactly two standard idempotent SPL associated-token
account instructions, with the same approved wallet as payer and token authority:

| Token | Mint | Derived token account |
|---|---|---|
| USDC | EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v | H6gj9yptxVDHujdSCgXfMbJ99eUDEWqSh9ynNHVW3uL1 |
| WSOL | So11111111111111111111111111111111111111112 | 996HohVUXQSB8YFBomTm1SkwiEBsVSaswETT5FDo3TLP |

These instructions create accounts; they do not deposit SOL, wrap funds, swap,
charge the 50bps platform fee or send tokens to another wallet. Idempotency
handles an account created by another process before execution.

At 2026-12-28T22:42:45Z, three successful read-only public mainnet RPC calls
estimated the exact unsigned message's cost:

| Component | Lamports | SOL |
|---|---:|---:|
| Rent per missing 165-byte account | 754475 | 0.000754475 |
| Rent for both missing accounts | 1508950 | 0.001508950 |
| Message network fee | 5000 | 0.000005000 |
| Total estimate | 1513950 | 0.001513950 |

This is an observed estimate, not a transfer, dollar price or guaranteed final
cost. `getFeeForMessage` returned context slot487166480. No account balance was
queried or retained. The discovery checkpoint found no USDC/WSOL accounts;
current account state and costs must be refreshed before any real action.

External receipts: `jupiter-fee-setup-estimate-current.json` and
`jupiter-fee-setup-current.json`. The external unsigned reference artifact is
`jupiter-fee-setup-unsigned-20261229.json` under the owned C: build directory.
Its blockhash expires; it must not be treated as a ready-to-send transaction.

The helper exposes `requiresSimulation` and `requiresWalletConfirmation`.
A future operator wallet flow must refresh the blockhash, verify these exact
instructions/accounts and rent, simulate successfully, then present the summary
for explicit wallet confirmation. The helper does not authenticate wallet
ownership, prove current blockhash freshness, perform simulation, or authorize
signing. No private keys or seed phrases are needed by the application.

Local tests deserialize v0, verify both programs/data/account lists, the sole
zero signature, fixed recipient, wrong-wallet/network rejection and malformed
lifetime rejection. This proves only the unsigned preparation scope; it does
not close the missing-account or trading-release gates.

Subsequent unsigned RPC simulation at2026-12-28T22:52:06Z returned HTTP200,err:null,28330compute units,confirmed context487169059. It used sigVerify:false and replaceRecentBlockhash:true;no signature/submission occurred. This does not createaccounts or replace simulation of the fresh final transaction before walletconfirmation. See external jupiter-fee-setup-simulation-read-current.json.


## Withdrawn operator confirmation interface

The former `/account/fee-setup` page, its component and obsolete browser fixture
have been removed at the user's request. There is no in-app account-creation or
commission-settings workflow. Do not use the historical preview URL.

The former implementation had passed its scoped tests and review; those receipts
remain historical evidence. No actual account creation or swap was proved by
those tests. The fee-account/onchain trading requirements remain open, and the
existing50bps setting is unchanged by this deletion.
