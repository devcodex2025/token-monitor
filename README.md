# Token Monitor ([$TMR](https://bags.fm/AUJgYtx8hif6tWxd79hGdwiitKMxsVRrSpz8hT4uBAGS))

A real-time transaction tracker for Solana tokens, powered by **Helius Webhooks**. Monitor buys, sells, and DEX activity with **zero latency** via instant push notifications.  

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Next.js](https://img.shields.io/badge/Next.js-000000?style=flat-square&logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Vercel](https://img.shields.io/badge/Deployed%20on-Vercel-black?style=flat-square&logo=vercel&logoColor=white)](https://vercel.com/)
[![Solana](https://img.shields.io/badge/Built%20on-Solana-9945FF?style=flat-square&logo=solana&logoColor=white)](https://solana.com/)
[![Helius](https://img.shields.io/badge/Powered%20by-Helius-FF6B00?style=flat-square&logo=helius&logoColor=white)](https://helius.dev/)

[![GitHub Stars](https://img.shields.io/github/stars/твійюзернейм/token-monitor?style=flat-square&logo=github)](https://github.com/твійюзернейм/token-monitor/stargazers)
[![GitHub Forks](https://img.shields.io/github/forks/твійюзернейм/token-monitor?style=flat-square&logo=github)](https://github.com/твійюзернейм/token-monitor/network/members)

![Token Monitor preview](/public/Token_Monitor_preview.png "Token Monitor preview")

## ⚡ Features

- **Real-time Webhooks**: Instant transaction notifications with 50-150ms latency
- **Zero Polling**: No API calls overhead - pure push architecture
- **Smart Parsing**: Auto-detects **BUY** vs **SELL** and identifies DEX (Pump.fun, Raydium, Jupiter, etc.)
- **Dual Mode**:
  - 🖥️ **Web Dashboard**: Cyberpunk-styled UI with sound alerts and animations
  - 📟 **CLI Mode**: Lightweight terminal interface
- **Data Source**: Powered by [Helius Webhooks](https://docs.helius.dev/webhooks-and-websockets/webhooks)
- **Early Radar**: CoinGecko-powered Solana pool scoring for early accumulation signals, volume acceleration, buy pressure, and low price drift
- **Wallet & Token Radar**: Wallet or single-token liquidity audits, cross-DEX pool migration alerts, slippage risk, 24-hour net flow, and Jupiter actions
- **Smart Money Tracker**: RPC-checked public wallet candidates, source-attributed metrics, wallet-owned Helius swaps, and a local watchlist
- **Tokenized Stocks**: Verified Solana xStocks discovery, market table, stock detail, issuers, listings, analytics, and SQLite-backed watchlists/alerts
- **Demo Portfolios**: Authenticated virtual stock and crypto portfolios with real market quotes, simulated trades, PnL, history and CSV exports
- **Wallet-free demo**: A built-in demo wallet and direct mint-address audit allow the full feature set to be tested without installing a browser wallet

> Detailed feature specifications are available in [docs/coingecko-update/FEATURES.md](docs/coingecko-update/FEATURES.md).

### Hackathon analytics routes

- `/analytics` — covered Solana market analytics shell
- `/analytics/discovery` — real new/trending pool discovery table
- `/tokens/:mint` — token overview, 12h/7d/30d primary-pool OHLCV, pool liquidity, and 24h flow
- `/api/analytics/discovery` — discovery JSON endpoint
- `/api/cg/token-intelligence/:mint` — token intelligence JSON endpoint
- `/compare` — shareable comparison of 2–4 Solana token mints
- `/share/token/:mint` — shareable token snapshot with Open Graph image and CSV/JSON exports
- `/api/v1/analytics/discovery` and `/api/v1/tokens/:mint` — versioned public read-only API
- `/embed/discovery` and `/embed/token/:mint` — iframe-ready discovery and token widgets
- `/analytics/stocks` — tokenized assets UI with verified-mapping and unavailable-feed states
- `/analytics/stocks/divergence` — equity divergence state and methodology
- `/analytics/stocks/after-hours` — after-hours research availability state
- `/watchlist` — guest/local watchlist fallback
- `/account` — personal dashboard shell
- Smart Money tracker — integrated application tab; see [the source and coverage notes](docs/guides/SMART_MONEY.md)

### Analytics CLI

Print current discovery candidates as machine-readable JSON:

```bash
npm run analytics -- discovery --json
npm run analytics -- discovery --json --min-liquidity 25000 --max-liquidity 300000
```

See [docs/guides/PUBLIC_API.md](docs/guides/PUBLIC_API.md) for the public API contract, response coverage, and examples.
See [docs/guides/PUBLIC_API.md](docs/guides/PUBLIC_API.md#discovery-widget) for the iframe embed snippet.

## 🎥 Introduction to Token Monitor web application

<video src="https://github.com/user-attachments/assets/bd51ed6c-223d-44bd-9038-f9a1b818582a" width="100%" controls autoplay loop muted>
  Your browser does not support the video tag.
</video>

<p align="center"><strong>Detailed intstructions how to work with application</strong></p>

## Quick Start

### 1. Installation
```bash
git clone <repo-url>
cd token-monitor
npm install
```

### 2. Configuration
Create a `.env.local` file:
```env
HELIUS_API_KEY=your_api_key_here
WEBHOOK_URL=https://your-domain.vercel.app/api/webhook
```

### 3. Deploy to Vercel
```bash
npm install -g vercel
vercel deploy --prod
```

### 4. Create Helius Webhook

**Via Dashboard:**
1. Visit https://dashboard.helius.dev/webhooks
2. Create Webhook → Enhanced Transactions
3. URL: `https://your-domain.vercel.app/api/webhook`
4. Types: `SWAP`, `TRANSFER`
5. Add token addresses

**Via CLI:**
```bash
npm run webhook create <TOKEN_ADDRESS>
npm run webhook list
npm run webhook delete <WEBHOOK_ID>
```

### 5. Start Monitoring

Open your Vercel URL and start tracking transactions in real-time!

## Tech Stack

- **Framework**: Next.js 14 (App Router)
- **Language**: TypeScript
- **Styling**: Tailwind CSS
- **Real-time**: Server-Sent Events (SSE) + Helius Webhooks
- **Integration**: @solana/web3.js, Helius API

## Architecture

```
Solana → Helius → Webhook (50ms) → SSE → UI
```

**Pure webhook-based** - no polling, no delays!

### Performance:
- **Latency**: 50-150ms from blockchain to UI
- **API Calls**: 0 (webhooks only)
- **Efficiency**: 100% (receive only real transactions)

**Read more**: [ARCHITECTURE.md](ARCHITECTURE.md)

## 🌱 Community and support

The project has own token - [$TMR](https://bags.fm/AUJgYtx8hif6tWxd79hGdwiitKMxsVRrSpz8hT4uBAGS)  
Token listed on [Bags.fm](https://bags.fm/AUJgYtx8hif6tWxd79hGdwiitKMxsVRrSpz8hT4uBAGS)   
Inside our app we using Helius technology
  
  
  
[![Bags.fm logo](public/bags-logo_32px.png)](https://bags.fm/AUJgYtx8hif6tWxd79hGdwiitKMxsVRrSpz8hT4uBAGS)&nbsp;&nbsp;&nbsp;[![Token Monitor logo](public/pump-monitor-logo-opt_64x32.webp)](https://bags.fm/AUJgYtx8hif6tWxd79hGdwiitKMxsVRrSpz8hT4uBAGS)&nbsp;&nbsp;&nbsp;[<img src="public/helius_logo.svg" height="32" />](https://helius.dev)
  
  
## 💸 Currency Conversion

The monitor automatically converts **USDC** and **USDT** transactions to **SOL equivalents** for consistent volume tracking. Original amounts are displayed in parentheses for verification.

- **Conversion Rate**: Configurable in `lib/transactionParser.ts` (default: ~$200/SOL)
- **Example Display**: `0.0050 SOL (1.00 USDC)`
- **Note**: Update `SOL_PRICE_USD` constant for accurate conversion

## 🧩 Countribution
- **If you see some bug**
- **Some feature that we can add**
- **Some new opportunities**
- **Smoother UI/UX design**
- **You are welcome!**

## 📄 License

This project is licensed under the **MIT License**. See the [LICENSE](LICENSE) file for details.

## 🏷️ Keywords

`solana` `blockchain` `pump.fun` `raydium` `trading-monitor` `nextjs` `typescript` `helius-api` `defi` `real-time`
