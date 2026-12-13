> Historical document. For current setup and provider behavior see the [README](../../README.md) and [verified implementation status](../../IMPLEMENTATION_STATUS.md). Earlier performance estimates and proposed features do not establish current coverage.

# CoinGecko Feature Update

## Feature 1: Long-Tail Accumulation Radar

### 1. Concept and user value

This feature finds early-stage Solana micro-tokens in the “long tail” where a stable inflow of buyers and growing buy volume are detected, but the price has not yet made a parabolic move. It allows users to identify position accumulation before the main hype begins.

### 2. Data architecture and CoinGecko API endpoints

- **Searching for new and active Solana pools**

  - `GET /onchain/networks/solana/new_pools`
  - `GET /onchain/networks/solana/trending_pools`

  These endpoints collect candidates with liquidity in the configured corridor, for example, from `$15,000` to `$500,000`, to filter out empty, low-quality pools and large top-tier tokens.

- **Retrieving pool candle and volume history**

  - `GET /onchain/networks/solana/pools/{pool_address}/ohlcv/hour`

  Parameters: `aggregate=1`, `limit=12`. This retrieves hourly data, including open/close prices and trading volume, for the last 12 hours.

- **Retrieving detailed transaction breakdowns**

  - `GET /onchain/networks/solana/pools/{pool_address}`

  This retrieves transaction metrics (`m5`, `h1`, `h6`, and `h24`) with `buys`, `sells`, `buyers`, and `sellers`, as well as `volume_usd`, `reserve_in_usd`, and `fdv_usd`.

### 3. Signal calculation logic (backend / scoring engine)

A server worker or API route, with 3–5 minute caching to conserve API limits, filters pools using four criteria:

1. **Buy Pressure**

   `h1.buys > h1.sells * 1.35` and `h6.buyers > h6.sellers * 1.25`.

2. **Volume Acceleration**

   The average hourly volume over the last 3 hours must be at least `1.5x` higher than the average hourly volume over the previous 9 hours.

3. **Low Price Drift**

   The 6-hour price change must remain between `-5%` and `+25%`, filtering out tokens that have already pumped, for example, by `+300%`, when entry may be too late.

4. **Liquidity safety**

   `reserve_in_usd >= 15000`, and the `volume_24h / reserve_in_usd` ratio must not exceed an anomaly threshold, for example, `< 15`, to filter out likely artificial or wash trading activity.

Each token receives an **Accumulation Score from 0 to 100**, calculated as a weighted sum of buyer imbalance, volume acceleration, and price stability indices.

### 4. Interface (frontend)

- Add a separate **Early Radar** tab or filter to the main monitor.
- Add the following columns and visual indicators to token cards or rows:
  - **Accumulation Score** badge, for example, `84/100 — Strong Accumulation`.
  - A mini **Buy vs Sell (1h / 6h)** indicator as a two-color bar (green/red) showing the number of unique buyers.
  - **Price Drift (6h)** next to **Volume Surge (%)**, visually highlighting the divergence between rising volume and a still-stable price.
- Add the attribution **“Market & Onchain Data powered by CoinGecko API”** in the table or widget footer.

## Feature 2: Personal Wallet Audit and Liquidity Migration Tracker

### 1. Concept and user scenario (user flow)

Instead of presenting an abstract list of tokens, the feature gives users personal, actionable value: they can see what is happening with their Solana tokens, whether liquidity is leaving those tokens, and whether new trading pools are appearing on major DEXs.

- **Step 1 — Trigger on the main screen:** Display an interactive banner or widget in the upper part of the interface:

  > **“Want to check the tokens in your wallet for liquidity risks and new pools?”** → **`Connect Wallet`** button

  Support Phantom, Solflare, and Backpack through `@solana/wallet-adapter-react`.

- **Step 2 — Scan Solana balances:** After connecting, the client or backend reads all mint addresses with non-zero balances in the user's wallet using Solana RPC `getParsedTokenAccountsByOwner` for standard SPL Token and Token-2022 accounts.

- **Step 3 — Deep enrichment through the CoinGecko API:** For each discovered mint address, request market and onchain data from CoinGecko API.

- **Step 4 — Personal “My Wallet Radar” dashboard:** Open a separate block or tab containing all user tokens, sorted by risk level or liquidity migration activity.

### 2. Data architecture and CoinGecko API endpoints

1. **Batch retrieval of all pools for wallet tokens**

   - `GET /onchain/networks/solana/tokens/multi/{addresses}`

   Up to 30 token addresses can be retrieved in a single request, which is critical for speed and API limit efficiency. The response includes the current price, FDV, `total_reserve_in_usd`, 24-hour volume, and a list of top pools (`top_pools`) for each wallet token.

2. **Liquidity migration and new pool tracking (cross-DEX tracker)**

   - `GET /onchain/networks/solana/tokens/{token_address}/pools`

   This returns the complete list of token pools across DEXs such as Raydium, Orca, Meteora, and PumpSwap, along with pool creation dates (`pool_created_at`) and reserves.

   The system compares discovered pools with the previous state stored in the database or in the user's `localStorage` and detects:

   - **New Pool Alert:** A new pool appeared within the last 24–72 hours.
   - **Liquidity Migration:** Liquidity moved from the primary pool, for example after bonding curve graduation, into concentrated or large AMM pools, or pool liquidity increased by more than `30%` over 24 hours.

3. **CoinGecko catalog status check**

   - `GET /simple/token_price/solana`
   - Alternatively, check whether `coingecko_coin_id` is present in the token response.

   This determines whether the token has already received an official listing or indexing in CoinGecko’s main catalog, indicating a graduate from the long tail.

### 3. Analytical modules for each wallet token

For each token found in the user's wallet, the interface should display four specific signals:

1. **Liquidity Health**

   - Total liquidity (`total_reserve_in_usd`) and the user’s position share of the pool depth.
   - Display a **“High Slippage Risk”** warning if the user's position exceeds `2–5%` of the pool reserve.

2. **Migration and new-pool feed**

   - Display the DEXs on which the token is currently traded, whether any recent new pools have appeared, and whether the token has a **CoinGecko Listed** status.

3. **24-hour smart flow**

   - The ratio of buys to sells (`buys / sells`) over the last 24 hours, indicating whether the token is being actively accumulated or distributed.

4. **One-click action (Solana integration)**

   - Add a **`Swap / Exit via Jupiter`** or **`Open Pool`** button that preloads the token mint address for a fast action through the connected wallet.

### 4. Implementation and security checklist (hackathon requirements)

- **API key security:** Requests to the CoinGecko API using `x-cg-pro-api-key` must be made exclusively through server-side API routes in Next.js App Router (`/api/cg/...`). The API key must never enter the client bundle or public GitHub repository.

- **Caching:** Use an in-memory cache or Redis/KV with a 60–180 second TTL for batch `/tokens/multi/{addresses}` requests so that data is returned instantly when the wallet is reopened.

- **Wallet-free demo mode:** Place a small **`Check Demo Wallet`** button next to **`Connect Wallet`**, with a preconfigured public address for an active Solana wallet. This lets hackathon judges test the complete feature with one click, even if the Phantom extension is not installed in the test browser.
