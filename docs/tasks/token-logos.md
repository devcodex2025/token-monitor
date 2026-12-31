# Token logos

- Виконано (VERIFIED): Added BTC, ETH and SOL logos to Volume split and JUP, BONK and WIF logos to the AI assistant allocation. Chart color markers, percentages and prices remain readable on mobile. Reused AssetLogo error handling; bundled demo logos and BTC/ETH fallbacks locally.
- Logo source: CoinGecko `/coins/markets` image metadata for bitcoin, ethereum, jupiter-exchange-solana, bonk and dogwifcoin; existing local Solana logomark.
- Протестовано:
  - `npm run typecheck` — exit 0, TypeScript passed.
  - `node tests/token-logos.mjs` — exit 0; Chrome at 1440, 390 and 344 px: six loaded logos, local fallback after remote image failure, retained chart color keys, cards and rows fit, downloaded sample JSON still contains only mint and weight. Mobile screenshots inspected: `outputs/token-logos-volume.png`, `outputs/token-logos-allocation.png`.
  - `node tests/volume-ring.mjs` — exit 0; particle animation, reduced motion, no WebGL, click, touch, keyboard and total reset passed.
  - `git diff --check` — exit 0.
- Initial browser test was BLOCKED (exit 1): incomplete mock discovery response caused rendering to fail before Volume split appeared. Fixed the test fixture to return discovery metadata; the complete rerun above passed.
- Local implementation commit: `b548a46` (Add token logos to volume split and portfolio demo). No push requested.
