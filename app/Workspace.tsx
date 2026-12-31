'use client';

import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import WorkspaceIntro from '@/components/WorkspaceIntro';
import CommunityActivity from '@/components/CommunityActivity';
import DashboardShell from '@/components/DashboardShell';
import MarketPulse, { Sparkline } from '@/components/MarketPulse';
import { CountUp, FadeContent, SpotlightCard } from '@/components/react-bits/Effects';
import { StockLogo } from '@/components/AssetLogo';
import type { TokenizedStock } from '@/types/tokenizedStocks';
import HeroIcon from '@/components/HeroIcon';
import { OrbLoader, QuoteCardSkeleton } from '@/components/Preloader';
import type { marketOverview } from '@/lib/coingecko';

const usd = (value: number) => value.toLocaleString('en-US', {style:'currency', currency:'USD'});

function useFeed<T>(url: string, owner = 'public') {
  const [result, set] = useState<{ owner: string; data: T | null }>();
  useEffect(() => {
    if (!owner) return;
    const controller = new AbortController();
    let retry: ReturnType<typeof setTimeout> | undefined;
    async function refresh(allowRetry = true) {
      try {
        const response = await fetch(url, {
          signal: controller.signal,
          ...(owner === 'public' ? {} : { cache: 'no-store' as const }),
        });
        if (response.status === 502 && allowRetry && !controller.signal.aborted && url.startsWith('/api/stocks?')) {
          retry = setTimeout(() => refresh(false), 2500);
          return;
        }
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!controller.signal.aborted) set({ owner, data });
      } catch {
        if (!controller.signal.aborted) set({ owner, data: null });
      }
    }
    refresh();
    const timer = setInterval(refresh, 240000);
    return () => { controller.abort(); clearTimeout(retry); clearInterval(timer); };
  }, [url, owner]);
  return result?.owner === owner ? result.data : undefined;
}

const tools = [
  ['PresentationChartLine','Token analytics','/analytics','Market overview','/analytics/discovery','Discovery','/analytics/events','Events'],
  ['BuildingLibrary','Tokenized stocks','/stocks','Listings','/stocks/issuers','Issuers','/stocks/compare','Compare'],
  ['GlobeAlt','Stock analytics','/stocks/analytics','Rankings','/analytics/stocks/adoption','Adoption','/analytics/stocks/divergence','Divergence'],
  ['wallet','Wallet radar','/monitor#wallet-radar','Wallet audit','/smart-money','Smart money','/compare','Compare tokens'],
  ['DocumentChartBar','Research','/reports','Reports','/analytics/research','Research library','/analytics/narratives','Narratives'],
  ['UserCircle','Account','/account','Profile','/pricing','Plans & pricing','/tmr','$TMR'],
] as const;

export default function Home() {
  useEffect(() => {
    if (location.hash === '#smart-money') location.replace('/smart-money' + location.search);
    else if (/^#(live|early-radar|wallet-radar|analytics)$/.test(location.hash))
      location.replace('/monitor' + location.search + location.hash);
  }, []);
  const { data: session, status } = useSession();
  const owner = session?.user?.id || '';
  const quotes = useFeed<Awaited<ReturnType<typeof marketOverview>>>('/api/markets');
  const stocks = useFeed<{data:(TokenizedStock & {points:number[]})[];checkedAt:number}>('/api/stocks?category=Tokenized%20stock&sort=volume&limit=3&sparkline=true');
  const leaders = stocks?.data.filter(asset => asset.volume24hUsd !== null && asset.volume24hUsd > 0);
  const radar = useFeed<{meta: {scannedPools: number; passedCount: number; generatedAt: number}}>('/api/analytics/discovery');
  const saved = useFeed<{items: unknown[]}>('/api/watchlist', owner);
  const funds = useFeed<{portfolios: unknown[]}>('/api/demo-portfolios', owner);
  const alerts = useFeed<{alerts: unknown[]}>('/api/stocks/alerts', owner);
  const personal = (count?: number) => status === 'unauthenticated' ? 'Sign in' : count ?? '—';
  const sol = quotes?.find(q => q.symbol === 'SOL');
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
      <WorkspaceIntro />
      <CommunityActivity />
      <div className="ws-head market-heading">
        <div className="flex items-center gap-3">
          <h2>Crypto markets</h2>
          <span className="hidden text-xs text-terminal-muted md:inline">CoinGecko · USD · 24h change · 7d chart</span>
          {quotes === undefined && <OrbLoader state="connecting" size={20} label="Syncing prices" />}
        </div>
        <a href="/analytics">Token analytics <HeroIcon name="ArrowUpRight"/></a>
      </div>
      <MarketPulse quotes={quotes} />
      <div className="ws-head market-heading">
        <div className="flex items-center gap-3">
          <h2>Most traded stocks</h2>
          {stocks === undefined && <OrbLoader state="searching" size={20} label="Ranking volume" />}
        </div>
        <a href="/stocks/analytics">Stock analytics <HeroIcon name="ArrowUpRight"/></a>
      </div>
      <section aria-label="Tokenized stocks by 24-hour volume" className="ws-grid ws-markets" aria-busy={stocks === undefined}>
        {leaders?.length ? leaders.map(asset => <a className="ws-quote tm-fade-in" key={asset.mintAddress} href={`/stocks/${asset.mintAddress}`}>
          <div className="min-w-0"><strong><StockLogo asset={asset}/>{asset.tokenTicker}
            {asset.change24hPct !== null && <small style={{color:asset.change24hPct < 0 ? '#ff737d' : '#63df9c'}}>{asset.change24hPct > 0 ? '+' : ''}{asset.change24hPct.toFixed(2)}%</small>}
          </strong><b>{asset.tokenPriceUsd === null ? '—' : usd(asset.tokenPriceUsd)}</b>
            <div className="mt-1 max-w-32 truncate text-xs text-terminal-muted">{asset.companyName}</div>
          </div>
          <Sparkline points={asset.points}/>
        </a>) : (stocks === undefined ? <QuoteCardSkeleton count={3} /> : <p role="status">Stock volume data unavailable</p>)}
      </section>
      <p className="mt-2 text-xs text-terminal-muted"><a href="/stocks" className="text-terminal-link">Solana tokenized stocks</a> · 7d chart · Ranked by 24h token volume among verified listings · ETFs excluded · CoinGecko / GeckoTerminal{stocks && ' · '+time(stocks.checkedAt)}</p>
      <div className="ws-head"><h2>Workspace</h2><span>{quotes && 'Prices as of ' + time(Math.min(...quotes.map(q => Date.parse(q.updated))))}</span></div>
      <section className="ws-grid" aria-label="Platform features">
        {cards.map(([icon,name,href,value,label,action],i) => <SpotlightCard href={href} key={name} className="ws-tile">
          <i aria-hidden data-sprite={icon} style={{backgroundPosition:(i%3*50)+'% '+(i<3?0:100)+'%'}}>
            {icon === 'PresentationChartLine' && <><span/><span/><span/></>}
            {icon === 'activity' && <><span/><span/><span/><span/><span/></>}
            {icon === 'star' && <svg className="ws-orbit" viewBox="0 0 100 100" focusable="false">
              <g transform="rotate(-22 53 32)" fill="none" strokeLinecap="round">
                <ellipse cx="53" cy="32" rx="31" ry="11" stroke="#ffb349" strokeWidth=".5" opacity=".4"/>
                <ellipse cx="53" cy="32" rx="31" ry="11" pathLength="100" stroke="#ffce70" strokeWidth=".9" strokeDasharray="12 38"/>
                <ellipse cx="53" cy="32" rx="31" ry="11" pathLength="100" stroke="#fff9dc" strokeWidth="2.6" strokeDasharray=".1 49.9"/>
              </g>
              <path d="M37 14l.8 3.2L41 18l-3.2.8L37 22l-.8-3.2L33 18l3.2-.8Z"/>
              <path d="M76 34l.8 3.2L80 38l-3.2.8L76 42l-.8-3.2L72 38l3.2-.8Z"/>
            </svg>}
            {icon === 'Briefcase' && <><span/><span/></>}
            {icon === 'bell' && <svg className="ws-echo" viewBox="0 0 100 100" focusable="false"
              fill="none" stroke="#ff9ecf" strokeWidth="1.65" strokeLinecap="round">
              <path d="M29 26Q22 30 21.7 38M78 41Q82 48 77 55"/>
              <path d="M29 26Q22 30 21.7 38M78 41Q82 48 77 55"/>
            </svg>}
          </i>
          <strong><HeroIcon name={icon}/>{name}</strong>
          <b>{typeof value === 'number' ? <CountUp to={value}/> : value}</b>
          <span>
            {value === '—'
              ? ([quotes,radar,radar,saved,funds,alerts][i] === null
                  ? 'Data unavailable'
                  : <OrbLoader state="working" size={20} label="Loading…" />)
              : label}
          </span>
          <div>{action}<HeroIcon name="ArrowUpRight"/></div>
        </SpotlightCard>)}
      </section>
      <div className="ws-head"><h2>More tools</h2><span>{radar && 'Radar scan · '+time(radar.meta.generatedAt)}</span></div>
      <FadeContent className="ws-grid">{tools.map(([icon,label,...links]) => <article key={label} className="ws-tool">
        <strong><HeroIcon name={icon}/>{label}</strong>
        {[0,2,4].map(i => <a key={i} href={links[i]}>{links[i+1]}</a>)}
      </article>)}</FadeContent>
      <div className="ws-head"><h2>Research guides</h2><a href="/guides" className="text-sm text-terminal-link">All guides →</a></div>
      <div className="ws-grid">
        <a className="ws-tool hover:border-terminal-accent" href="/guides/solana-token-mint"><strong><HeroIcon name="search"/>Verify a Solana mint</strong></a>
        <a className="ws-tool hover:border-terminal-accent" href="/guides/buying-pressure"><strong><HeroIcon name="radar"/>Read buying pressure</strong></a>
        <a className="ws-tool hover:border-terminal-accent" href="/guides/pool-liquidity"><strong><HeroIcon name="activity"/>Compare liquidity and volume</strong></a>
      </div>
    </main>
  </DashboardShell>;
}
