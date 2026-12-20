const destinations = {
  home: ['/', 'Token Monitor dashboard'],
  monitor: ['/monitor', 'Track live Solana trades'],
  smartMoney: ['/smart-money', 'Track Solana smart money wallets'],
  radar: ['/early-radar', 'Scan for buying pressure'],
  markets: ['/analytics', 'Solana market overview'],
  events: ['/analytics/events', 'Explore market events'],
  discovery: ['/analytics/discovery', 'Discover Solana pools'],
  compare: ['/compare', 'Compare token liquidity'],
  stocks: ['/stocks', 'Browse tokenized stocks'],
  equities: ['/stocks/analytics', 'Stock volume and liquidity rankings'],
  pairs: ['/stocks/compare', 'Compare tokenized stocks'],
  issuers: ['/stocks/issuers', 'Check stock issuers'],
  guides: ['/guides', 'Solana research guides'],
  mint: ['/guides/solana-token-mint', 'How to verify a token mint'],
  flow: ['/guides/buying-pressure', 'How to read buying pressure'],
  pools: ['/guides/pool-liquidity', 'Pool liquidity and trading volume'],
  pricing: ['/pricing', 'Compare monitoring plans'],
  tmr: ['/tmr', 'How $TMR payments work'],
} as const;

type Key = keyof typeof destinations;
const topics: Record<string, Key[]> = {
  '/': ['markets', 'stocks', 'guides'],
  '/analytics': ['discovery', 'events', 'pools'],
  '/analytics/discovery': ['radar', 'compare', 'mint'],
  '/analytics/events': ['markets', 'radar', 'flow'],
  '/monitor': ['mint', 'discovery', 'smartMoney'],
  '/smart-money': ['monitor', 'radar', 'discovery'],
  '/early-radar': ['flow', 'pools', 'events'],
  '/compare': ['discovery', 'pools', 'pairs'],
  '/stocks': ['equities', 'pairs', 'issuers'],
  '/stocks/compare': ['stocks', 'equities', 'pools'],
  '/stocks/analytics': ['stocks', 'pairs', 'issuers'],
  '/pricing': ['tmr', 'home', 'guides'],
  '/tmr': ['pricing', 'mint', 'monitor'],
  '/guides': ['home', 'monitor', 'markets'],
  '/guides/buying-pressure': ['radar', 'events', 'guides'],
  '/guides/pool-liquidity': ['compare', 'markets', 'guides'],
  '/guides/solana-token-mint': ['monitor', 'tmr', 'guides'],
};

export default function RelatedLinks({ path }: { path: string }) {
  const stocks = path.startsWith('/stocks/') || path.startsWith('/analytics/stocks/');
  const account = /^\/(account|watchlist|alerts|portfolios)/.test(path);
  const keys: Key[] =
    topics[path] ??
    (stocks
      ? ['stocks', 'equities', 'pairs']
      : account
        ? ['pricing', 'stocks', 'discovery']
        : ['monitor', 'compare', 'pools']);
  return (
    <section className="related-links" aria-label="Related research">
      <h2>
        {stocks || path === '/stocks'
          ? 'Research tokenized stocks'
          : account
            ? 'Explore your workspace'
            : 'Continue exploring'}
      </h2>
      <div>
        {keys.map((key) => {
          const [url, title] = destinations[key];
          return (
            <a key={key} href={url}>
              {title} <span aria-hidden>↗</span>
            </a>
          );
        })}
      </div>
    </section>
  );
}
