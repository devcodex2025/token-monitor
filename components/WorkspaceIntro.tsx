'use client';

import { useEffect, useRef, useState } from 'react';
import { useInView } from 'motion/react';
import PortfolioCheckout from './PortfolioCheckout';
import SavedPortfolioPicker from './SavedPortfolioBuy';
import { useSession } from 'next-auth/react';
import HeroIcon from './HeroIcon';
import AssetLogo from './AssetLogo';
import ParticleRays from './ParticleRays';
import { useThemeAccent } from './Preloader';
import { MAX_IMPORT_BYTES, type WeightedImportRow } from '@/lib/portfolioImportFormat';
import { portfolioRows } from '@/lib/portfolioSwap';

const skill = '/skills/token-monitor-portfolio/SKILL.md';
const assets = [
  { name: 'JUP', logo: '/logos/tokens/jup.png', weight: '50', mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN' },
  { name: 'BONK', logo: '/logos/tokens/bonk.jpg', weight: '30', mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' },
  { name: 'WIF', logo: '/logos/tokens/wif.jpg', weight: '20', mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm' },
];
const sample = 'data:application/json;charset=utf-8,' + encodeURIComponent(
  JSON.stringify(assets.map(({ mint, weight }) => ({ mint, weight })), null, 2)
);
const steps = [
  {
    title: 'Build with an AI Skill', icon: 'DocumentChartBar',
    detail: 'Build your own Solana portfolio. Give the skill your tokens and target percentages, then ask it to generate portfolio.json.',
    links: [['Download AI Skill', skill], ['View instructions', skill + '#token-monitor-portfolio-builder']],
  },
  {
    title: 'Import', icon: 'Briefcase',
    detail: 'Choose your portfolio.json. Check each Solana mint and target weight before tracking or buying.',
    links: [['Paper tokens', '/portfolios/crypto#json-import'], ['Paper stocks', '/portfolios/stocks#json-import']],
  },
  {
    title: 'Track in Real Time', icon: 'activity',
    detail: 'Check prices for your imported tokens every minute. Open Live Monitor to follow individual trades.',
    links: [['Live Monitor', '/monitor'], ['Early Radar', '/early-radar']],
  },
  {
    title: 'Buy in One Click', icon: 'wallet',
    detail: 'Set a USDC budget and review your holdings. Larger portfolios need separate wallet approvals. Each confirmed purchase is final.',
    links: [['Track wallet', '/portfolios/tracker']],
  },
] as const;

function Installer() {
  const [origin, setOrigin] = useState('');

  const [status, setStatus] = useState('Copy');
  useEffect(() => {
    setOrigin(window.location.origin);

  }, []);
  const command = 'npx skills add ' + origin + ' --skill token-monitor-portfolio';
  useEffect(() => {
    if (status === 'Copy') return;
    const timer = setTimeout(() => setStatus('Copy'), 2500);
    return () => clearTimeout(timer);
  }, [status]);
  return <div className="tour-install">
    <div>
      <b>Install AI Skill</b>
      <button disabled={!origin} aria-live="polite" onClick={async () => {
        try { await navigator.clipboard.writeText(command); setStatus('Copied'); }
        catch { setStatus('Select text'); }
      }}>
        <svg width="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
          <rect x="8" y="8" width="13" height="13" rx="3"/><path d="M16 5V4a2 2 0 0 0-2-2H5a3 3 0 0 0-3 3v9a2 2 0 0 0 2 2h1"/>
        </svg>{status}
      </button>
    </div>
    <code>{origin && command}</code>
    <small>Run in your project folder, then choose your AI assistant.</small>
  </div>;
}

function Allocation() {
  return <div className="tour-allocation">
    <div className="tour-ring">
      <svg viewBox="0 0 100 100" aria-hidden>
        {assets.map(({ name, weight }, i) => <circle key={name} cx="50" cy="50" r="42" fill="none"
          stroke="currentColor" strokeWidth="12" pathLength="100" strokeLinecap="round"
          strokeDasharray={Number(weight) - 6 + ' 100'} strokeDashoffset={[-3,-53,-83][i]}/>)}
      </svg>
      <strong>100%</strong>
    </div>
    <div>{assets.map(({ name, logo, weight }) => <div key={name}>
      <div className="tour-asset"><AssetLogo src={logo} symbol={name} size={22}/><b>{name}</b><span>{weight}%</span></div>
      <i style={{width: weight + '%'}}/>
    </div>)}</div>
  </div>;
}

function PortfolioPrices({ rows }: { rows: WeightedImportRow[] }) {
  const [quotes,setQuotes] = useState<{prices: Map<string,number>; time: number; stale: boolean} | null>();
  useEffect(()=>{
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function update() {
      try {
        const response = await fetch('/api/cg/tokens/multi/'+rows.map(row=>row.mint).join(','), {signal:controller.signal,cache:'no-store'});
        if (!response.ok) throw new Error();
        const {data,meta} = await response.json();
        const prices = new Map<string,number>();
        for (const {attributes} of data) {
          const price = Number(attributes.price_usd);
          if (Number.isFinite(price) && price>0) prices.set(attributes.address,price);
        }
        if (!controller.signal.aborted) setQuotes({prices,time:meta.fetchedAt,stale:meta.stale});
      } catch {
        if (!controller.signal.aborted) setQuotes(null);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(update,60000);
      }
    }
    void update();
    return ()=>{controller.abort();clearTimeout(timer)};
  },[rows]);
  return <>
    <div className="tour-list">{rows.map(({mint,weight})=>{
      const price = quotes?.prices.get(mint);
      return <div key={mint} className="tour-row">
        <a href={'https://solscan.io/token/'+mint} target="_blank" rel="noopener noreferrer" title={mint}>
          {mint.slice(0,4)}…{mint.slice(-4)} ↗
        </a><small>{weight}%</small>
        <strong>{price ? '$'+price.toLocaleString('en-US',{maximumSignificantDigits:6}) : '—'}</strong>
      </div>;
    })}</div>
    <small>{quotes ? (quotes.stale ? 'Stale prices · ' : 'CoinGecko · ')+new Date(quotes.time).toLocaleTimeString()
      : quotes===null ? 'Prices unavailable. Retrying in one minute.' : 'Checking prices…'}</small>
  </>;
}
function PriceDemo() {
  const [point, setPoint] = useState(6);
  const prices = [1000,1012,1006,1032,1021,1034,1052,1040,1056,1075,1062,1084];
  const coords = prices.map((p,i) => [i*30,100-(p-1000)]);
  return <>
    <div className="tour-kpi">${prices[point].toLocaleString('en-US')} <small>+{((prices[point]-1000)/10).toFixed(1)}%</small></div>
    <svg className="tour-chart" viewBox="-8 0 346 116" aria-hidden
      onPointerMove={event => {
        const box = event.currentTarget.getBoundingClientRect();
        setPoint(Math.max(0, Math.min(11, Math.round((event.clientX-box.left)/box.width*11))));
      }}>
      <defs><linearGradient id="tour-fill" x2="0" y2="1">
        <stop stopColor="currentColor" stopOpacity=".4"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/>
      </linearGradient></defs>
      <polygon points={'0,116 '+coords.join(' ')+' 330,116'} fill="url(#tour-fill)"/>
      <polyline points={coords.join(' ')} fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" pathLength="1"/>
      <path d={'M'+coords[point]+'V116'} stroke="currentColor" strokeDasharray="3 3"/>
      <circle cx={coords[point][0]} cy={coords[point][1]} r="5" fill="currentColor"/>
    </svg>
    <input aria-label="Portfolio sample hour" type="range" min="0" max="11" value={point}
      onChange={e => setPoint(Number(e.target.value))}/>
    <small>{point + 9}:00 UTC · Sample portfolio value</small>
  </>;
}

function Preview({ index, imported, onImport, openImport }: { openImport: () => void; index: number; imported: WeightedImportRow[] | null; onImport: (rows: WeightedImportRow[] | null) => void }) {
  const {data: session} = useSession();
  const [error, setError] = useState('');
  async function read(file: File) {
    onImport(null);
    setError('');
    try {
      if (file.size > MAX_IMPORT_BYTES) throw new Error();
      onImport(portfolioRows(JSON.parse(await file.text())));
    } catch {
      setError('Use a JSON file up to 16 KiB with unique Solana mints and weights totaling 100%.');
    }
  }

  return <div className="tour-preview">
    <div className="tour-sheet">
      <header><HeroIcon name={steps[index].icon} />{['AI assistant', 'portfolio.json', imported ? 'Token prices' : 'Portfolio value', 'Order review'][index]}<small>{index === 3 ? 'Mainnet' : imported && index > 0 ? 'Imported' : 'Demo'}</small></header>
      {index === 0 ? <>
        <p>“Use token-monitor-portfolio to generate portfolio.json with 50% JUP, 30% BONK and 20% WIF.”</p>
        <Allocation />
      </> : index === 1 ? <>
        <div className="tour-list">{(imported ?? assets).map(({mint,weight}) =>
          <div className="tour-row" key={mint}><code>{mint}</code><strong>{weight}%</strong></div>)}</div>
        <label className="tour-action">{imported ? 'Replace JSON' : 'Import portfolio.json'}
          <input type="file" className="sr-only" accept=".json,application/json" onChange={event=>{
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void read(file);
          }}/>
        </label>
        {error && <p role="alert">{error}</p>}
        {imported && <button className="tour-clear" onClick={()=>onImport(null)}>Clear import</button>}
      </> : index === 2 ? (imported ? <PortfolioPrices rows={imported}/> : <PriceDemo />) : imported ?
        <PortfolioCheckout rows={imported}/> : <SavedPortfolioPicker key={session?.user?.id} openImport={openImport}/>}
      {index < 2 && <a className="tour-action" href={sample} download="portfolio.json">↓ &nbsp; {index ? 'Download sample JSON' : 'Generate sample JSON'}</a>}
    </div>
  </div>;
}

export default function WorkspaceIntro() {
  const { accentColor } = useThemeAccent();
  const [index, setIndex] = useState(0);
  const [imported, setImported] = useState<WeightedImportRow[] | null>(null);
  const [playing, setPlaying] = useState(false);
  const ref = useRef<HTMLElement>(null);
  const visible = useInView(ref, { amount: 0.25 });
  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setPlaying(!motion.matches);
    update();
    motion.addEventListener('change', update);
    return () => motion.removeEventListener('change', update);
  }, []);
  const step = steps[index];
  return <section className="ws-intro" id="portfolio-tour" ref={ref} aria-labelledby="intro-title">
    <ParticleRays color={accentColor} particleColor={accentColor} originX={0.51}
      spread={1.45} angle={-5} particleCount={8000} particleSize={1.5} speed={0.7} />
    <div className="tour-body" onPointerDown={() => setPlaying(false)} onFocus={() => setPlaying(false)}>
      <div className="tour-copy">
        <small>Solana portfolio builder</small>
        <h1 id="intro-title" key={index}>{step.title}</h1>
        <p>{step.detail}</p>
        {index===0 && <Installer />}
        <div className="tour-links" onPointerEnter={() => setPlaying(false)}>{step.links.map(([label, href]) =>
          <a key={href} href={href} download={href === skill ? 'SKILL.md' : undefined}>{label}<HeroIcon name="ArrowUpRight"/></a>)}</div>
      </div>
      <Preview key={index} index={index} imported={imported} onImport={setImported} openImport={()=>{setPlaying(false);setIndex(1)}}/>
    </div>
    <div className="tour-steps" role="group" aria-label="How Token Monitor works">
      {steps.map(({title, icon}, i) => <button key={title} aria-pressed={i === index}
        onClick={() => {setPlaying(false); setIndex(i);}}>
        <HeroIcon name={icon}/>{title}
        {index === i && <i style={{animationPlayState: playing && visible ? 'running' : 'paused'}}
          onAnimationEnd={() => setIndex((i+1)%steps.length)}/>}
      </button>)}
      <button aria-label={playing ? 'Pause demo' : 'Play demo'} onClick={() => setPlaying(!playing)}>
        <HeroIcon name={playing ? 'pause' : 'play'}/>
      </button>
    </div>
  </section>;
}
