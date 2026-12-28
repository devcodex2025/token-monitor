# Swap fee benchmark and proposed policy

Checked 2026-12-28 against official spot-swap fee documentation. This is a
pricing recommendation, not an activated fee or proof of competitive execution.

| Product | Published platform fee | Important comparison detail |
|---|---|---|
| Phantom | 0.85% on most swaps | Network/bridge costs separate; some Cash flows exempt. [Source](https://help.phantom.com/articles/5985106844435) |
| Axiom | 1.00% spot base | Published cashback tiers imply0.95–0.75% net before referral adjustments; referral signups receive10% discount. Claiming/reward conditions matter. [Source](https://axiom.trade/docs/getting-started/fees/axiom-fees) |
| GMGN | 1% per transaction | Network/priority/tips and pool costs are distinct. [Source](https://docs.gmgn.ai/index/gmgn-fees-settings) |
| Trojan | 1% with20% cashback stated in current FAQ | Arithmetic equivalent0.8% after that cashback, subject to actual receipt and cashback conditions. [FAQ](https://docs.trojanonsolana.com/overview/trojan-on-solana-faq) |

These products are adjacent wallet/trading interfaces, not identical investment
products. Rates exclude network/rent/priority, pool fees, token taxes, slippage
and price impact. A lower headline fee does not prove a better final quote.
Solflare's published0.5% default slippage is not a swap platform fee and was
excluded. BullX's old published1% schedule was not treated as a current active
competitor quote without verifying its trading availability.

## Recommendation awaiting rate approval

Recommend **50bps (0.5%) per successful swap**, uniformly for all plans and both
crypto/tokenized-stock swaps; no volume tiers or cashback required for MVP.
This is below the four headline comparator fees while retaining a simple fee
model. It is not a profitability forecast; provider/RPC/support costs and actual
volumes remain to be measured. The user approved uniformity, not a numeric rate.

Illustrative fee arithmetic only:100USD swap notional →0.50USD platform fee;
1000USD →5USD. On /order referrals, Jupiter's documented20% integrator share
would leave0.40USD/4USD before our operating costs if those fees were actually
collected. The selected /build path documents no Jupiter swap fee, but LP and
network costs remain. These examples are not market quotes or earned revenue.
See [the adapter decision](JUPITER_COMMERCE_ADR.md).

The supplied recipient authority is
`kUMEKAPv1rd2TtnxsJrTvtZ6LDdjK7bmKFF8HzwYi95`.
Local installed PublicKey parsing confirmed a canonical32-byte address only.
Ownership and onchain account state were not verified. This wallet address must
not be passed as /build feeAccount: a mint-specific token account with verified
mint,authority and token program is required. No accounts were created and no
rent, signing or transfers occurred.

Interpretation for implementation: one platform rate across Jupiter buy/sell
payments and membership tiers. Existing prepaid subscription prices, TMR payment
matching and demo accounting are unchanged. If the user intends a surcharge on
subscription payments too, its basis and disclosure need a separate explicit
contract rather than silently modifying existing billing.

Before real-buy activation: approved bps, supported fee mint/token account,
transaction verification, exact fee display and receipt reconciliation, plus
current trading/account/provider release gates. Pending decision does not block
offline implementation of the fail-closed policy and validation tests.
