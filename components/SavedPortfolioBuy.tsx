'use client';

import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { FULL_WEIGHT } from '@/lib/portfolioImportFormat';
import { quantityUnitsToString } from '@/lib/portfolioAccounting';
import { portfolioRows, USDC_MINT } from '@/lib/portfolioSwap';
import PortfolioCheckout from './PortfolioCheckout';
import HeroIcon from './HeroIcon';

type Saved = { id: string; portfolioType: 'crypto' | 'stocks' };
type Position = { assetMint: string; assetSymbol: string; quantityUnits: string; marketValueCents: string | null; stale: boolean };

function allocation(positions: Position[]) {
  const held = positions.filter(p => BigInt(p.quantityUnits) > 0n);
  if (!held.length) throw new Error('Add holdings to your demo portfolio first.');
  if (held.length > 5) throw new Error('One transaction supports up to five tokens. No holdings were excluded.');
  if (held.some(p => p.assetMint === USDC_MINT.toBase58())) throw new Error('USDC is the payment token. Remove it from the buy list first.');
  if (held.some(p => p.stale || !p.marketValueCents || BigInt(p.marketValueCents) <= 0n))
    throw new Error('Every holding needs a current market value. Refresh prices and try again.');
  const total = held.reduce((sum,p) => sum + BigInt(p.marketValueCents!), 0n);
  let cumulative = 0n;
  let allocated = 0n;
  const rows = held.map(p => {
    cumulative += BigInt(p.marketValueCents!);
    const target = cumulative * FULL_WEIGHT / total;
    const weight = quantityUnitsToString(target - allocated);
    allocated = target;
    return { mint: p.assetMint, weight };
  });
  try {
    return { rows: portfolioRows(rows), symbols: held.map(p => p.assetSymbol) };
  } catch {
    throw new Error('Unable to verify all token addresses and weights.');
  }
}

export function SavedPortfolioBuy({portfolio}: {portfolio: Saved}) {
  const [open,setOpen] = useState(false);
  const [data,setData] = useState<ReturnType<typeof allocation>>();
  const [error,setError] = useState('');
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    async function load() {
      let message = 'Could not load holdings. Close and retry.';
      try {
        const response = await fetch('/api/demo-portfolios/'+encodeURIComponent(portfolio.id)+'/positions',
          {cache:'no-store', signal:controller.signal});
        if (!response.ok) throw new Error();
        const {positions} = await response.json();
        if (controller.signal.aborted) return;
        try { setData(allocation(positions)); }
        catch (cause) {
          if (cause instanceof Error && !(cause instanceof TypeError || cause instanceof SyntaxError)) message = cause.message;
          setError(message);
        }
      } catch { if (!controller.signal.aborted) setError(message); }
    }
    void load();
    return () => controller.abort();
  },[open,portfolio.id]);
  return <div className="saved-order">
    <button className={open ? 'tour-clear' : 'tour-action'} aria-expanded={open}
      onClick={()=>{setData(undefined);setError('');setOpen(!open)}}>
      {!open && <HeroIcon name="wallet"/>}{open ? 'Close order review' : 'Buy in One Click'}
    </button>
    {open && <div className="saved-review">
      <b>Real purchase · Solana mainnet</b>
      {error ? <p role="alert">{error}</p> : !data ? <p role="status">Loading holdings…</p> : <>
        <small>Budget follows current market weights. Virtual cash is excluded. Network fees may apply even if the transaction fails.</small>
        <PortfolioCheckout rows={data.rows} symbols={data.symbols}/>
      </>}
    </div>}
  </div>;
}

export default function SavedPortfolioPicker({openImport}: {openImport:()=>void}) {
  const {status,data} = useSession();
  const user = data?.user?.id;
  const [list,setList] = useState<Saved[] | null>();
  const [selected,setSelected] = useState('');
  const [retry,setRetry] = useState(0);
  useEffect(()=>{
    if (!user) return;
    const controller = new AbortController();
    setList(undefined);
    fetch('/api/demo-portfolios',{cache:'no-store',signal:controller.signal})
      .then(async response=>{
        if (!response.ok) throw new Error();
        const {portfolios} = await response.json();
        if (!Array.isArray(portfolios)) throw new Error();
        if (!controller.signal.aborted) setList(portfolios);
      }).catch(()=>{if (!controller.signal.aborted) setList(null)});
    return ()=>controller.abort();
  },[user,retry]);
  const current = list?.find(p=>p.id===selected) ?? list?.[0];
  if (status==='loading' || (user && list===undefined)) return <p role="status">Checking saved portfolios…</p>;
  if (status==='authenticated' && (!user || list===null)) return <p role="alert">Could not load portfolios. <button className="tour-clear" onClick={()=>setRetry(n=>n+1)}>Retry</button></p>;
  return <>
    {user && current ? <>
      <label className="tour-budget">Demo portfolio
        <select value={current.id} onChange={e=>setSelected(e.target.value)}>
          {list?.map(p=><option key={p.id} value={p.id}>{p.portfolioType==='crypto'?'Crypto':'Stock'} Demo Portfolio</option>)}
        </select>
      </label>
      <SavedPortfolioBuy key={current.id} portfolio={current}/>
    </> : <>
      <p>Create a portfolio first.{!user && ' Already have one? Sign in to access it.'}</p>
      <a href="/portfolios" className="tour-action">Create portfolio</a>
    </>}
    <small className="block mt-3">0.5% platform fee · Up to 0.5% slippage per swap</small>
    <button className="tour-clear" onClick={openImport}>Import portfolio.json</button>
  </>;
}
