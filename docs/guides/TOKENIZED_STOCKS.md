# Tokenized Stocks Module

## Routes

- `/stocks` — market overview and the verified-assets table
- `/stocks/new` — issuance/discovery feed
- `/stocks/issuers` — verified issuer directory
- `/stocks/issuers/:slug` — issuer detail route
- `/stocks/analytics` — available market rankings and coverage limitations
- `/stocks/compare` — cross-token comparison view
- `/stocks/:mintAddress` — individual verified stock detail
- `/watchlist` — guest watchlist including tokenized-stock favorites

## Discovery and verification

The discovery service combines:

- the official xStocks product registry,
- CoinGecko's public coin registry and Solana platform mint mapping,
- Solana `getMultipleAccounts` confirmation, and
- existing CoinGecko/GeckoTerminal market and pool data adapters.

No asset is marked verified without a canonical Solana mint and RPC account.
The default registry rejects name-only or ticker-only matches. Candidates with
official issuer support and Solana deployment are persisted in SQLite.

Ondo candidates remain excluded until an official Solana mint is independently
resolved. DEX addresses, names or ticker resemblance are never used as an issuer
identity.

## Data integrity

- Missing prices, market caps, volume, liquidity and holder counts are `N/A`,
  never zero.
- Token market cap and traditional company market cap are not mixed.
- Traditional reference prices and premium/discount are unavailable until a
  licensed, timestamped equity provider is configured.
- Stale or missing provider records are marked as incomplete coverage.
- Listing/first-trade/first-liquidity dates are not inferred from pool discovery.
- Smart Money purchase/sale attribution is unavailable until confirmed
  wallet-owned balance changes can be attributed to a token.

## Persistence

SQLite is stored in `data/stocks.sqlite`. It persists verified-token snapshots,
watchlist entries and alert definitions locally. Guest watchlists remain scoped
to a browser guest identifier; account-wide cross-device synchronization requires
the application's account backend.

Provider keys remain server-side. The application does not expose private
CoinGecko or Helius credentials.
