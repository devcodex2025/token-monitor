# Smart Money / KOL Wallet Tracker

The tracker is a tab in the main Token Monitor interface. Its seed list contains
the 20 candidate wallets supplied for this feature.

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
- The portfolio figure is explicitly partial: CoinGecko-priced SPL holdings
  from the existing wallet audit, up to 60 positions. It excludes native SOL
  and may omit assets, so it is not presented as total portfolio value.
- Activity comes from Helius Enhanced Transactions. A swap is included only
  when the decoded transaction identifies wallet-owned token changes,
  transfers, or swap events. Latest activity is polled every 30 seconds; the
  history scan is capped at 1,000 source transactions and indicates when it may
  be incomplete.
- Shared purchases are intersections of decoded wallet-owned swap outputs or
  positive token balance changes for watchlisted wallets. An empty result means
  none were confirmed in the scanned data, not that no overlap exists.

The personal watchlist is stored in browser `localStorage`; it is not synced
between devices or accounts. Helius-dependent activity and overlap endpoints
require the configured server key (`HELIUS_API_KEY`) or a user key already
stored by the application.
