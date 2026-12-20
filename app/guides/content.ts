export const guides = {
  'solana-token-mint': {
    summary:
      'Two tokens can share a symbol. Start with the mint address, then check which pool and transactions belong to that exact token.',
    tool: '/monitor',
    action: 'Open the Solana trade monitor',
    sections: [
      [
        'What is a Solana mint address?',
        'A mint address identifies a particular token on Solana. A wallet can hold many tokens, and a liquidity pool can contain a pair of tokens. Pasting a wallet or pool address into a mint search can give you an empty result.',
      ],
      [
        'How do I check a mint before tracking it?',
        'Copy the full address from the issuer’s published token details. Compare it character by character with the mint shown in a Solana explorer. Check the network as well. A matching logo, symbol or shortened address is insufficient.',
      ],
      [
        'How do I follow the trades?',
        'Paste the mint into Live Monitor. Start with historical activity to check the token and time range, then switch to live monitoring to follow incoming trades. Open a transaction in the explorer and compare the token balance changes with the direction shown in the feed.',
      ],
      [
        'Why might a trade be missing?',
        'Check the mint and active filters first. The monitor relies on Helius transaction data and parsers for supported trading venues. Provider limits, delayed responses and unsupported instructions can leave gaps. An empty feed alone cannot establish that there was no trading.',
      ],
    ],
    source: 'Solana documentation on mints and token accounts',
    url: 'https://solana.com/docs/tokens',
  },
  'buying-pressure': {
    summary:
      'A surge in buys can come from a small set of wallets. Compare transaction counts with buyer counts and check how the pool’s trading volume has changed.',
    tool: '/early-radar',
    action: 'Scan Solana pools in Early Radar',
    sections: [
      [
        'What does buying pressure mean here?',
        'Early Radar compares buy and sell transactions over one hour and buyer and seller counts over six hours. The first comparison measures trade frequency. The second helps show whether activity extends to more addresses. One person can control multiple addresses.',
      ],
      [
        'How is volume acceleration calculated?',
        'Divide average hourly trading volume in the most recent three hourly candles by the average of the preceding nine. A ratio of 1.5 means the recent hourly average is 50% higher. Without a complete series and a positive baseline, the volume check cannot pass.',
      ],
      [
        'Which pools pass the strict filter?',
        'A pool must pass all four checks below. These are Token Monitor screening rules. A passing score cannot establish intent, identify independent owners or predict a price move.',
      ],
      [
        'What should I inspect next?',
        'Open a result and compare the six-hour buyer count with the one-hour transaction flow. Check the pool and observation time before comparing it with another venue. Discovery uses a sample of new and trending pools, so an absent token may simply be outside the sample.',
      ],
    ],
    source: 'CoinGecko documentation on hourly pool candles',
    url: 'https://docs.coingecko.com/reference/pool-ohlcv-contract-address',
  },
  'pool-liquidity': {
    summary:
      'Liquidity describes assets in a trading pool at a point in time. Volume describes trades over a period. A busy pool can still have little liquidity.',
    tool: '/compare',
    action: 'Compare Solana tokens',
    sections: [
      [
        'How do I compare two Solana pools?',
        'Start with Token Discovery and open the token by its mint address. Check the pool addresses, trading pairs and venues on the token page. The same token can trade against different quote assets, so compare prices in the same currency and at similar observation times.',
      ],
      [
        'Why do volume and reserves differ?',
        'A pool’s USD reserve is a snapshot of the assets it holds. A 24-hour volume figure adds up the value of trades over a day. The same assets can change hands repeatedly. Dividing volume by reserve measures turnover relative to current size. It cannot tell you the execution price for a specific trade.',
      ],
      [
        'How is a price difference calculated?',
        'Token Monitor subtracts the reference price from the pool price, divides by the reference price and multiplies by 100. The sign depends on which price you use as the reference. Stale observations, different quote assets and fees can all affect the comparison.',
      ],
      [
        'What if a price or reserve is missing?',
        'Leave that pool out of the calculation until comparable data is available. A missing observation and a measured zero have different meanings. Check the provider timestamp and open the original pool before drawing conclusions.',
      ],
    ],
    source: 'CoinGecko pool metrics and trading activity',
    url: 'https://docs.coingecko.com/reference/trending-pools-network',
  },
} as const;
export type Slug = keyof typeof guides;
export const slugs = Object.keys(guides) as Slug[];
