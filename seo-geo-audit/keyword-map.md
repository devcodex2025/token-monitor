# Keyword Map — Token Monitor

16 indexed public pages + 3 dynamic/personal areas (not indexed).

## Indexed public pages (15)
| URL | Primary keyword | Intent |
|---|---|---|
| / | Solana token tracker & pool scanner | navigational |
| /monitor | Solana live trade monitor mint address | informational |
| /smart-money | Solana smart money wallet tracker | informational |
| /early-radar | Solana buying pressure scanner | informational |
| /analytics | Solana market analytics & pool coverage | informational |
| /analytics/discovery | New & trending Solana pools | informational |
| /analytics/events | Solana market events & token signals | informational |
| /compare | Compare Solana tokens | commercial |
| /stocks | Tokenized stocks & ETFs on Solana | informational |
| /stocks/compare | Compare tokenized stocks | commercial |
| /pricing | Token Monitor plans & $TMR payments | commercial |
| /tmr | $TMR on Solana | informational |
| /guides | Solana token research guides | informational |
| /guides/solana-token-mint | Verify Solana mint address | informational |
| /guides/buying-pressure | Read buying pressure on Solana | informational |
| /guides/pool-liquidity | Compare Solana pool liquidity & volume | informational |

## Non-indexed (personal / dynamic)
Personal: /account, /account/settings, /watchlist, /alerts, /portfolios/*, /reports/*, /embed/*, /share/*, /markets/[coin], /tokens/[mint], /stocks/[mintAddress], /stocks/issuers/*, /stocks/new, /stocks/analytics, /analytics/launchpads, /analytics/lifecycle, /analytics/narratives, /analytics/research, /analytics/stocks/* (301 → /stocks).

## Cannibalization check
- Guide cluster (mint / buying-pressure / pool-liquidity) targets distinct questions; no overlapping primaries.
- Commercial pages (/compare, /stocks/compare, /pricing) each have a distinct primary (token compare vs stock compare vs plans).
- Redirects: `/analytics/stocks` → `/stocks` (301, `next.config.mjs`). Verified.

## GEO entities / questions
- Hubs: Token Monitor, Solana pools, early radar, smart money wallets, tokenized stocks.
- Guides: verify mint; read buying pressure; compare liquidity/volume — each answers a specific question with dated sources (2026-12-14).
- $TMR & plans: direct answers at top of page (no fluff).
