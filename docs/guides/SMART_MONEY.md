# Smart Money / KOL Wallet Tracker

The [Solana Smart Money tracker](https://token-monitor-2.vercel.app/smart-money)
lists the checked wallet addresses from the 20-candidate seed list. The old
`/monitor#smart-money` link opens `/smart-money` in the browser.

## Verification and identity labels

- Addresses must be canonical Base58 Solana public keys and return an account
  from Solana `getMultipleAccounts` before they are listed.
- Each candidate's Subglow profile must contain the same wallet, the
  Kolscan-attributed public label, and the matching X profile URL. Candidates
  that cannot be confirmed are excluded.
- The displayed name is a public label, not a verified identity. Subglow says
  these labels are self-published and does not verify the person behind them.
- Avatars are served from Kolscan's public profile image URLs. Profile links
  point to X, Kolscan, Subglow, and Solscan.
- RPC and profile checks are cached server-side for up to 10 minutes. The
  source and last-check timestamp are included in the response.

## Metrics and activity coverage

- Source-reported realized PnL and trade counts are read from Subglow for 24h,
  7d, and 30d when published. 90d values are unavailable from this source.
- Win rate is only shown when the wallet appears in Subglow's 30-day
  leaderboard. It is not represented as a rate for another selected period.
- ROI, unrealized PnL, and trading volume are not reported without a source or
  a reliable cost basis; the UI labels them unavailable rather than treating
  missing data as zero.
- Wallet Portfolio loads the first page of Solana assets from CoinGecko's
  balance endpoint. If unavailable, the SPL holdings fallback combines Solana RPC
  with CoinGecko or GeckoTerminal prices and skips the detailed pool audit. This
  fallback excludes native SOL. The donut covers only priced positions in the
  displayed snapshot. Unpriced holdings remain in the list.
- Activity comes from Helius Enhanced Transactions. A swap is included only
  when the decoded transaction identifies wallet-owned token changes,
  transfers, or swap events. The first view scans one page of up to 100 source
  transactions. Decoded sent and received legs, amounts, DEX source and explorer
  links are shown when available. Older pages are loaded on demand up to ten
  pages. After each request the next poll starts in 30 seconds. CoinGecko token
  names load separately and raw mint links are available immediately. If no
  Helius key is set, the feed can use CoinGecko Wallet Trades when the plan
  supports it. CoinGecko rows are attributed by transaction sender.
- Shared purchases are intersections of decoded wallet-owned swap outputs or
  positive token balance changes for watchlisted wallets. An empty result means
  none were confirmed in the scanned data, not that no overlap exists.

Following wallets requires a valid account session. The follow list is stored in
PostgreSQL and scoped to the account. When signing in on a browser with a legacy
local list, users can explicitly import its checked wallets. Deployments must
apply `20261220020000_smart_money_follows.sql` before enabling follows.

Helius-dependent endpoints use the server's `HELIUS_API_KEY` or a user key
already set in the app. Server-key activity pages reuse a 20-second provider
cache. Personal follows are never served from a shared cache.
