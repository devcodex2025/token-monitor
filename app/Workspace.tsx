'use client';

import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import DashboardShell from '@/components/DashboardShell';
import HeroIcon from '@/components/HeroIcon';
import type { marketOverview } from '@/lib/coingecko';

function useFeed<T>(url: string, owner = 'public') {
  const [result, set] = useState<{ owner: string; data: T | null }>();
  useEffect(() => {
    if (!owner) return;
    const controller = new AbortController();
    async function refresh() {
      try {
        const response = await fetch(url, { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!controller.signal.aborted) set({ owner, data });
      } catch {
        if (!controller.signal.aborted) set({ owner, data: null });
      }
    }
    refresh();
    const timer = setInterval(refresh, 240000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [url, owner]);
  return result?.owner === owner ? result.data : undefined;
}

function Sparkline({ points }: { points: number[] }) {
  if (points.length < 2) return null;
  const min = Math.min(...points);
  const span = Math.max(...points) - min || 1;
  return <svg viewBox="0 0 132 46" aria-label="7-day price history">
    <polyline stroke="rgb(var(--tm-accent))" strokeWidth="1.7" fill="none"
      points={points.map((v,i) => [i*132/(points.length-1),44-42*(v-min)/span].join(',')).join(' ')} />
  </svg>;
}

const tools = [
  ['PresentationChartLine','Token analytics','/analytics','Market overview','/analytics/discovery','Discovery','/analytics/events','Events'],
  ['BuildingLibrary','Tokenized stocks','/stocks','Listings','/stocks/issuers','Issuers','/stocks/compare','Compare'],
  ['GlobeAlt','Stock analytics','/stocks/analytics','Rankings','/analytics/stocks/adoption','Adoption','/analytics/stocks/divergence','Divergence'],
  ['wallet','Wallet radar','/monitor#wallet-radar','Wallet audit','/monitor#smart-money','Smart money','/compare','Compare tokens'],
  ['DocumentChartBar','Research','/reports','Reports','/analytics/research','Research library','/analytics/narratives','Narratives'],
  ['UserCircle','Account','/account','Profile','/pricing','Plans & pricing','/tmr','$TMR'],
] as const;

export default function Home() {
  useEffect(() => {
    if (/^#(live|early-radar|wallet-radar|smart-money|analytics)$/.test(location.hash))
      location.replace('/monitor' + location.search + location.hash);
  }, []);
  const { data: session, status } = useSession();
  const owner = session?.user?.id || '';
  const quotes = useFeed<Awaited<ReturnType<typeof marketOverview>>>('/api/markets');
  const radar = useFeed<{meta: {scannedPools: number; passedCount: number; generatedAt: number}}>('/api/analytics/discovery');
  const saved = useFeed<{items: unknown[]}>('/api/watchlist', owner);
  const funds = useFeed<{portfolios: unknown[]}>('/api/demo-portfolios', owner);
  const alerts = useFeed<{alerts: unknown[]}>('/api/stocks/alerts', owner);
  const personal = (count?: number) => status === 'unauthenticated' ? 'Sign in' : count ?? '—';
  const sol = quotes?.find(q => q.symbol === 'SOL');
  const usd = (value: number) => value.toLocaleString('en-US', {style:'currency',currency:'USD'});
  const cards = [
    ['PresentationChartLine','Dashboard','/analytics',sol ? usd(sol.price) : '—','SOL / USD','Explore market analytics'],
    ['activity','Live Monitor','/monitor',radar?.meta.scannedPools ?? '—','Pools scanned by radar','Track transactions by mint'],
    ['radar','Early Radar','/early-radar',radar?.meta.passedCount ?? '—','Matching pools','Review accumulation signals'],
    ['star','Watchlist','/watchlist',personal(saved?.items.length),'Saved assets','Follow tokens and stocks'],
    ['Briefcase','Portfolios','/portfolios',personal(funds?.portfolios.length),'Paper portfolios','Test strategies with virtual funds'],
    ['bell','Alerts','/alerts',personal(alerts?.alerts.length),'Price rules','Manage stock price targets'],
  ] as const;
  const time = (stamp: number) => new Date(stamp).toLocaleString('en-GB',{timeZone:'UTC',dateStyle:'medium',timeStyle:'short'}) + ' UTC';
  return <DashboardShell title="Home">
    <main className="workspace">
      <div className="ws-head"><h1>Solana token tracker</h1><span>CoinGecko · USD · 24h change · 7d chart</span></div>
      <p className="mb-4 max-w-3xl text-sm leading-6 text-terminal-secondary">
        Track Solana trades by <a className="text-terminal-link" href="/monitor">token mint</a> or
        explore <a className="text-terminal-link" href="/analytics/discovery">new and trending pools</a>.
        Compare liquidity, volume and buyer activity without connecting a wallet.
      </p>
      <section aria-label="Market prices" className="ws-grid ws-markets" aria-busy={quotes === undefined}>
        {quotes?.map(q => <article className="ws-quote" key={q.symbol}>
          <div><strong>{q.image && <img width="20" height="20" src={q.image} alt="" />}{q.symbol}
            {q.change !== null && <small style={{color:q.change < 0 ? '#ff737d' : '#63df9c'}}>{q.change > 0 ? '+' : ''}{q.change.toFixed(2)}%</small>}
          </strong><b>{usd(q.price)}</b></div><Sparkline points={q.points}/>
        </article>) ?? <p>{quotes === null ? 'Market data unavailable' : 'Loading prices…'}</p>}
      </section>
      <div className="ws-head"><h2>Workspace</h2><span>{quotes && 'Prices as of ' + time(Math.min(...quotes.map(q => Date.parse(q.updated))))}</span></div>
      <section className="ws-grid" aria-label="Platform features">
        {cards.map(([icon,name,href,value,label,action],i) => <a href={href} key={name} className="ws-tile">
          <i aria-hidden style={{backgroundPosition:(i%3*50)+'% '+(i<3?0:100)+'%'}} />
          <strong><HeroIcon name={icon}/>{name}</strong>
          <b>{value}</b>
          <span>{value === '—' ? ([quotes,radar,radar,saved,funds,alerts][i] === null ? 'Data unavailable' : 'Loading…') : label}</span>
          <div>{action}<HeroIcon name="ArrowUpRight"/></div>
        </a>)}
      </section>
      <div className="ws-head"><h2>More tools</h2><span>{radar && 'Radar scan · '+time(radar.meta.generatedAt)}</span></div>
      <section className="ws-grid">{tools.map(([icon,label,...links]) => <article key={label} className="ws-tool">
        <strong><HeroIcon name={icon}/>{label}</strong>
        {[0,2,4].map(i => <a key={i} href={links[i]}>{links[i+1]}</a>)}
      </article>)}</section>
      <div className="ws-head"><h2>Research guides</h2><a href="/guides" className="text-sm text-terminal-link">All guides →</a></div>
      <div className="ws-grid">
        <a className="ws-tool hover:border-terminal-accent" href="/guides/solana-token-mint"><strong><HeroIcon name="search"/>Verify a Solana mint</strong></a>
        <a className="ws-tool hover:border-terminal-accent" href="/guides/buying-pressure"><strong><HeroIcon name="radar"/>Read buying pressure</strong></a>
        <a className="ws-tool hover:border-terminal-accent" href="/guides/pool-liquidity"><strong><HeroIcon name="activity"/>Compare liquidity and volume</strong></a>
      </div>
    </main>
  </DashboardShell>;
}
