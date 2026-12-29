import type { Metadata } from 'next';

// Keep one public origin across production aliases, previews and local builds.
export const origin = 'https://token-monitor-2.vercel.app';
export const absolute = (path: string) => new URL(path, origin).href;

export const pages = {
  '/': [
    'Solana Token Tracker & Pool Scanner',
    'Track Solana token trades, discover pools with rising buying activity and compare liquidity. Explore CoinGecko market data without connecting a wallet.',
  ],
  '/monitor': [
    'Solana Live Trade Monitor by Mint Address',
    'Enter a Solana token mint to follow buys, sells and liquidity events. Switch between recent transaction history and live monitoring with Helius data.',
  ],
  '/smart-money': [
    'Solana Smart Money Wallet Tracker',
    'Track recent swaps and token holdings for public-label Solana wallets. See what each wallet sent and received, and follow wallets from your account.',
  ],
  '/early-radar': [
    'Solana Buying Pressure Scanner | Early Radar',
    'Screen Solana pools by buy and sell activity, volume acceleration, price changes and liquidity. See which checks each pool passed and inspect the trades.',
  ],
  '/analytics': [
    'Solana Market Analytics & Pool Coverage',
    'Review the Solana pools scanned, filtered by liquidity and evaluated for buying pressure. See the source and time of the latest market sample.',
  ],
  '/analytics/discovery': [
    'New & Trending Solana Pools',
    'Find new and trending Solana pools by token name or mint. Filter by pool age and compare liquidity, trading volume and buyer activity.',
  ],
  '/analytics/events': [
    'Solana Market Events & Token Signals',
    'Explore rule-based events in the current Solana pool sample. Check the observation time, token, severity and underlying activity for each signal.',
  ],
  '/compare': [
    'Compare Solana Tokens by Mint Address',
    'Compare two to four Solana tokens by liquidity, market data and 24-hour trading activity. Share a comparison using the selected mint addresses.',
  ],
  '/stocks': [
    'Tokenized Stocks & ETFs on Solana',
    'Browse tokenized stocks and ETFs on Solana. Check issuer details, mint addresses, onchain liquidity and trading volume before comparing assets.',
  ],
  '/stocks/compare': [
    'Compare Tokenized Stocks on Solana',
    'Select two to four stock tokens and compare reported onchain prices, liquidity and volume. Review issuer details and data coverage.',
  ],
  '/pricing': [
    'Plans, Limits & $TMR Payments',
    'Compare Free, Standard and Premium watchlist and paper portfolio limits. Review 30-day and annual plans priced in USDC and paid in $TMR.',
  ],
  '/tmr': [
    '$TMR on Solana | Mint Address & Utility',
    'Verify the Token Monitor mint address, find $TMR on Bags and check swap routes. Learn how $TMR payments work for Standard and Premium.',
  ],
  '/guides': [
    'Solana Token Research Guides',
    'Learn how to verify a token mint, interpret buying pressure and compare liquidity across Solana pools. Follow each guide in Token Monitor.',
  ],
  '/guides/solana-token-mint': [
    'How to Track a Solana Token by Mint Address',
    'Find the right token when several share a ticker. Verify the Solana mint, open the trade monitor and check individual transactions.',
  ],
  '/guides/buying-pressure': [
    'How to Read Buying Pressure on Solana',
    'Learn the difference between buys and buyers. See how Early Radar measures rising volume, price movement and liquidity in Solana pools.',
  ],
  '/guides/pool-liquidity': [
    'How to Compare Solana Pool Liquidity and Volume',
    'Check what a pool holds, how much changed hands and when two prices are comparable. Learn how missing observations affect a Solana token comparison.',
  ],
} as const;

export type PublicPath = keyof typeof pages;

export function pageMetadata(path: PublicPath): Metadata {
  const [subject, description] = pages[path];
  const title = subject + ' | Token Monitor';
  const url = absolute(path);
  const social = path === '/' ? {
    title: 'Token Monitor | Solana Portfolio Builder & Live Tracker',
    description: 'Build a portfolio with an AI skill, import your JSON and watch Solana token prices in real time.',
  } : { title, description };
  const images = [
    {
      url: absolute('/social-card?v=portfolio-2'),
      width: 1200,
      height: 630,
      alt: 'Token Monitor — Build a Solana portfolio and track prices in real time',
    },
  ];
  return {
    title,
    description,
    alternates: { canonical: url },
    robots: { index: process.env.VERCEL_ENV !== 'preview', follow: true },
    openGraph: {
      type: path.startsWith('/guides/') ? 'article' : 'website',
      ...social,
      url,
      siteName: 'Token Monitor',
      images,
    },
    twitter: { card: 'summary_large_image', ...social, images },
  };
}
