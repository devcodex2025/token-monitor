'use client';

import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { FULL_WEIGHT } from '@/lib/portfolioImportFormat';
import { quantityUnitsToString } from '@/lib/portfolioAccounting';
import { portfolioRows, USDC_MINT } from '@/lib/portfolioSwap';
import PortfolioCheckout from './PortfolioCheckout';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import HoldButton from './react-bits/HoldButton';
import SignInModal from './SignInModal';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import HeroIcon from './HeroIcon';

type Saved = { id: string; portfolioType: 'crypto' | 'stocks' };
type Position = { assetMint: string; assetSymbol: string; quantityUnits: string; allocationValueCents: string | null; reference?: boolean; delayed: boolean; quoteTimestamp: number | null };

function allocation(positions: Position[]) {
  const held = positions.filter(p => BigInt(p.quantityUnits) > 0n);
  if (!held.length) throw new Error('Add holdings to your demo portfolio first.');
  if (held.length > 50) throw new Error('Checkout supports up to 50 holdings. No holdings were excluded.');
  if (held.some(p => p.assetMint === USDC_MINT.toBase58())) throw new Error('USDC is the payment token. Remove it from the buy list first.');
  const missing = held.filter(p => !p.quoteTimestamp || !p.allocationValueCents || BigInt(p.allocationValueCents) <= 0n);
  if (missing.length)
    throw new Error('No recent positive valuation for ' + missing.map(p => p.assetSymbol || p.assetMint).join(', ') + '. No holdings were excluded.');
  const total = held.reduce((sum,p) => sum + BigInt(p.allocationValueCents!), 0n);
  let cumulative = 0n;
  let allocated = 0n;
  const rows = held.map(p => {
    cumulative += BigInt(p.allocationValueCents!);
    const target = cumulative * FULL_WEIGHT / total;
    const weight = quantityUnitsToString(target - allocated);
    allocated = target;
    return { mint: p.assetMint, weight };
  });
  try {
    return { references: held.filter(p => p.reference).map(p => p.assetSymbol || p.assetMint), oldest: Math.min(...held.map(p => p.quoteTimestamp!)), delayed: held.some(p => p.delayed), rows: portfolioRows(rows), symbols: held.map(p => p.assetSymbol) };
  } catch {
    throw new Error('Unable to verify all token addresses and weights.');
  }
}

export function SavedPortfolioBuy({portfolio}: {portfolio: Saved}) {
  const router = useRouter();
  return <div className="saved-order">
    <HoldButton
      className="tour-action"
      icon={<HeroIcon name="wallet"/>}
      doneLabel="Opening checkout…"
      radius={30}
      backgroundColor="linear-gradient(110deg,var(--bright),var(--strong))"
      textColor="rgb(var(--tm-bg))"
      fillColor="rgb(var(--tm-bg))"
      fillTextColor="var(--bright)"
      onHold={() => router.push('/account/buy?portfolio='+portfolio.portfolioType)}
    >
      Buy in One Click <span className="buy-hint">· Hold 2s</span>
    </HoldButton>
  </div>;
}

function SavedReview({portfolio}: {portfolio: Saved}) {
  const [data,setData] = useState<ReturnType<typeof allocation>>();
  const [refresh,setRefresh] = useState(0);
  const [error,setError] = useState('');
  useEffect(() => {

    const controller = new AbortController();
    async function load() {
      let message = 'Could not load holdings. Try refreshing prices.';
      try {
        const response = await fetch('/api/demo-portfolios/'+encodeURIComponent(portfolio.id)+'/positions?purpose=allocation',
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
  },[portfolio.id,refresh]);
  return <div className="saved-review">
      {error ? <p role="alert">{error} <button className="tour-clear" onClick={()=>{setError(''); setRefresh(n=>n+1)}}>Refresh prices</button></p> : !data ? <p role="status">Loading holdings…</p> : <>
        <small>Budget follows estimated market weights. Oldest price as of {new Date(data.oldest).toLocaleString()}. {data.delayed && 'Stock prices may be delayed up to one hour. '}Swaps use new quotes. Virtual cash is excluded. Network fees may apply even if the transaction fails.</small>
        {data.references.length > 0 && <small>Budget estimates for {data.references.join(', ')} use underlying stock prices from Jupiter. Token swap prices may differ.</small>}
        <PortfolioCheckout rows={data.rows} symbols={data.symbols} account/>
      </>}
  </div>;
}

export default function SavedPortfolioPicker({openImport,accountType}: {openImport?:()=>void; accountType?:Saved['portfolioType']}) {
  const {data} = useSession();
  return <Picker key={data?.user?.id + ':' + accountType} openImport={openImport} accountType={accountType}/>;
}

function Picker({openImport,accountType}: {openImport?:()=>void; accountType?:Saved['portfolioType']}) {
  const [signIn,setSignIn] = useState(false);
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
  if (accountType) {
    if (!user) return <>
      <button className="tour-action" onClick={()=>setSignIn(true)}>Sign in to access your portfolio</button>
      <SignInModal open={signIn} onClose={()=>setSignIn(false)}/>
    </>;
    const match = list?.find(p=>p.portfolioType===accountType);
    return match ? <SavedReview key={match.id} portfolio={match}/> : <>
      <p>Create a portfolio first.</p>
      <Link className="tour-action" href={'/portfolios/'+accountType}>Create portfolio</Link>
    </>;
  }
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

export function WalletControl() {
  const {publicKey,disconnect,connecting} = useWallet();
  const {setVisible} = useWalletModal();
  return <div className="checkout-wallet">
    <HeroIcon name="wallet"/>
    <span>{publicKey ? <code>{publicKey.toBase58()}</code> : 'Solana wallet'}</span>
    <button disabled={connecting} onClick={()=>publicKey ? void disconnect() : setVisible(true)}>
      {connecting ? 'Connecting…' : publicKey ? 'Disconnect' : 'Connect wallet'}
    </button>
  </div>;
}
