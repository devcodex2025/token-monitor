# TMR plans and checkout

The primary navigation and footer link to /pricing and /tmr. Plans link to the mint and watchlist. The token page links back to pricing and to its market details. No existing URLs move. Prices in lib/plans.ts are USDC benchmarks. No USDC payment is accepted.

## Model for 30 days

Use [the standalone calculator](../pricing-model.html) in a browser. On 13 December 2026 the illustrative monthly budget used [CoinGecko Analyst](https://www.coingecko.com/en/api/pricing) $129, [Helius Developer](https://www.helius.dev/pricing) $49, [Vercel Pro](https://vercel.com/pricing) $20 for one seat and [Supabase Pro](https://supabase.com/pricing) $25 for one Micro project. No subscriptions were purchased. Review provider billing, endpoint access, rate limits and commercial terms before launch. No spend telemetry has been used.

Standard costs 7 USDC and Premium costs 12 USDC for 30 days. At 1 USDC = 1 USD and 5% conversion loss, revenue of at least 223 / (1 − 0.05 − 0.20) = 297.34 USDC rounded up targets a 20% operating margin. Ten Standard purchases bring in 70 USDC. Eight Standard and two Premium purchases bring in 80 USDC. Both scenarios fall short of the illustrative $223 monthly budget. The model excludes payroll, taxes, acquisition, refunds and API overages. The merchant receives TMR and is responsible for any subsequent conversion.

500k CoinGecko credits and 10M Helius credits are shared monthly pools. Counts of saved assets are not API quotas. Reserve 20% for free users, retries and system work as a starting assumption. That leaves 40k CoinGecko and 800k Helius credits per paid account if split evenly across ten accounts. These budgets are planning targets only. Monitor actual billed credits before promising always-on monitoring. A distinct uncached 10-second fallback stream can issue 259,200 history requests in 30 days, before any initial history backfill. Request and credit units are different. Track streaming, enhanced transaction and wallet endpoint costs separately. Reprice or cap usage if usage exceeds the model.

## Runtime

Apply supabase/migrations/20261213170000_tmr.sql after the existing schema before rolling out application changes. Set TMR_RECIPIENT to the merchant's public mainnet wallet. SOLANA_RPC_URL and NEXT_PUBLIC_SOLANA_RPC_URL must use mainnet. JUPITER_API_KEY is optional for quote requests. Keep private keys outside the app. The SQL role policy is limited to token_monitor_app. The local prototype on port 33127 links to the actual app on port 3000.

A signed-in account requests a quote in /pricing. The server uses [Jupiter order quotes](https://developers.jup.ag/docs/swap/order-and-execute) to estimate a buy then check minimum sale proceeds. The app never signs or executes these swap orders. It rejects missing routes, price impact over 5%, an estimate adjustment above 15%, or final proceeds outside 100–102% of target. The UI offers 45 seconds to initiate wallet approval. A finalized transaction must land within the order time window. Solana network fees and any token account rent are in SOL. A direct payment outside checkout does not grant access.

Payment uses an SPL transferChecked and unique memo. A finalized signature, matching payer, token mint, destination, reference and exact net units must all match. Verification is idempotent. A pending receipt is stored in the current browser per user. Use Check payment on the same browser after finalization. No automatic renewals. After expiration, existing assets remain and new entries use Free limits. Each demo portfolio is counted separately.

## Tests

Run tests/verify_plans.ts via tsx with TEST_DATABASE_URL pointing to a local PostgreSQL admin database capable of creating temporary databases. Tests use mock quotes and parsed transaction fixtures. They make no payments.

## Annual access

Apply 20261213190000_billing_period.sql after the order migration. Existing orders default to 30 days. New orders store the billing period at checkout. Annual access lasts 365 days from activation. The full purchase is quoted and paid once in TMR. No renewal, change in limits or automatic switch of API contracts occurs.

Standard costs 70 USDC upfront for 365 days and saves 14 USDC (16.67%) versus 84 USDC for twelve 30-day purchases. Premium costs 120 USDC upfront and saves 24 USDC (16.67%) versus 144 USDC. Twelve 30-day purchases cover 360 days. Annual pricing applies automatically to every new annual purchase. The monthly equivalents are 5.83 USDC for Standard and 10.00 USDC for Premium.

Ten annual Standard purchases bring in 700 USDC. At 5% conversion cost, annual API rates of $1,238 for CoinGecko and $490 for Helius, plus $240 for Vercel and $300 for Supabase, the estimated annual loss is $1,603. The estimated loss with monthly API contracts is $2,011.

Checkout rejects stale prices before preparing an order. Reload pricing and request a new quote if prompted. Changing the billing period clears the previous quote. Verification of a submitted transfer uses the amount and period stored when its order was prepared. Active plans retain their access and expiry dates.
