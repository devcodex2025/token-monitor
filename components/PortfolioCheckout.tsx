'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { Connection } from '@solana/web3.js';
import bs58 from 'bs58';
import { allocatePortfolio, checkPortfolioAvailability, confirmPortfolioPurchase, portfolioBatch, PortfolioReviewError, preparePortfolio } from '@/lib/portfolioSwap';
import type { WeightedImportRow } from '@/lib/portfolioImportFormat';
import { JupiterBuildQuoteError } from '@/lib/jupiterBuildQuote';

type Order = Awaited<ReturnType<typeof preparePortfolio>>;
const unavailableMessages = {
  'wrong-network': 'Purchases paused. Checkout requires Solana mainnet.',
  'rpc-unavailable': 'Purchases paused. The Solana RPC is unavailable. Retry the check.',
  'fee-account-invalid': 'Purchases paused. The platform USDC fee account failed verification.',
};
const units = (n: bigint, decimals=6) => {
  const scale = 10n**BigInt(decimals);
  const fraction = String(n%scale).padStart(decimals,'0').replace(/0+$/,'');
  return String(n/scale)+(fraction ? '.'+fraction : '');
};

export default function PortfolioCheckout({rows,symbols,account}:{account?:boolean; rows: WeightedImportRow[]; symbols?: string[]}) {
  const connection = useMemo(() => typeof window === 'undefined' ? undefined : new Connection(
    new URL('/api/portfolio-checkout/rpc', window.location.origin).href,
    {commitment:'confirmed', disableRetryOnRateLimit:true},
  ), []);
  const {publicKey,signTransaction} = useWallet();
  const {setVisible} = useWalletModal();
  const wallet = publicKey?.toBase58();
  const [start,setStart]=useState(0);
  const [size,setSize]=useState(rows.length>5 ? 1 : rows.length);
  const [confirmed,setConfirmed]=useState(false);
  const [buyer,setBuyer]=useState('');
  const end=Math.min(rows.length,start+size);
  const split=start>0 || end<rows.length;
  const wrongWallet=!!buyer && buyer!==wallet;
  const [budget,setBudget]=useState('');
  const [order,setOrder]=useState<Order>();
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState('');
  const [receipt,setReceipt]=useState('');
  const [availability,setAvailability]=useState<Awaited<ReturnType<typeof checkPortfolioAvailability>>>();
  const [availabilityAttempt,setAvailabilityAttempt]=useState(0);
  const available=availability==='ready' || availability==='fee-account-missing';
  const key='tm:portfolio-order:'+wallet;
  const active = useRef(true);
  const listRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const list=listRef.current;
    if(list && start>0) list.scrollTop=(list.children[start] as HTMLElement).offsetTop;
  },[start]);
  useEffect(()=>{
    active.current=true;
    setOrder(undefined);
    setStatus('');
    setReceipt('');
    if(wallet) {
      try { setReceipt(localStorage.getItem(key) || ''); }
      catch { setStatus('Allow local storage to protect pending orders.'); }
    }
    return ()=>{active.current=false};
  },[connection,key,wallet]);
  useEffect(()=>{
    if (!connection) return;
    let cancelled=false;
    setAvailability(undefined);
    void checkPortfolioAvailability(connection).then(result=>{
      if(!cancelled) setAvailability(result);
    });
    return ()=>{cancelled=true};
  },[connection,availabilityAttempt]);
  useEffect(()=>{
    if(!order) return;
    const timer=setTimeout(()=>{
      setOrder(undefined);
      setStatus('Quote expired. Review fresh prices before signing.');
    },Math.max(0,order.expires-Date.now()));
    return ()=>clearTimeout(timer);
  },[order]);
  let plan: ReturnType<typeof allocatePortfolio> | undefined;
  try { plan=allocatePortfolio(rows,budget); } catch { /* Show validation at review. */ }

  const batch=plan && portfolioBatch(plan,start,size);
  const frozen=busy || !!receipt || start>0 || confirmed || wrongWallet;

  async function review() {
    if(!connection || !publicKey || busy || !available || wrongWallet || confirmed || !batch) return;
    setBusy(true);
    setStatus('Checking every swap and simulating the full transaction…');
    try {
      const quote=await preparePortfolio(connection,publicKey,rows,budget,{start,size});
      setOrder(quote);
      setStatus('');
    } catch(error) {
      if (error instanceof PortfolioReviewError) {
        const index=rows.findIndex(row=>row.mint===error.mint);
        const asset=symbols?.[index] || (error.mint && `${error.mint.slice(0,4)}…${error.mint.slice(-4)}`);
        setStatus(asset ? `${asset} · ${error.message}` : error.message);
      } else if (error instanceof JupiterBuildQuoteError) {
        const seconds = Math.max(1,Math.ceil(((error.retryAt ?? Date.now())-Date.now())/1000));
        setStatus(error.kind==='rate_limited' ? `Jupiter quote limit reached. Try again in ${seconds} sec. No order was sent.`
          : error.kind==='expired' ? 'Quote expired. Review fresh prices before signing.'
          : error.kind==='invalid_response' ? 'Checkout could not verify the Jupiter quote. Try again later. No order was sent.'
          : 'Jupiter quotes are temporarily unavailable. Try again later. No order was sent.');
      } else {
        setStatus('Checkout could not verify the transaction. Retry the review. No order was sent.');
      }
    } finally {setBusy(false)}
  }

  async function buy() {
    if(!connection || confirmed || wrongWallet || !order || order.wallet!==wallet || !signTransaction || busy || !available) return;
    setBusy(true);
    setOrder(undefined);
    let sent=false;
    try {
      await navigator.locks.request(key,{ifAvailable:true},async lock=>{
        if(!lock || localStorage.getItem(key)) {
          setStatus('Check the pending order for this wallet before buying again.');
          return;
        }
        if(Date.now()>=order.expires) throw new Error();
        setStatus('Review the transaction in your wallet.');
        const original=order.transaction.message.serialize();
        const signed=await signTransaction(order.transaction);
        const bytes=signed.message.serialize();
        if(!active.current || Date.now()>=order.expires || original.length!==bytes.length ||
          !original.every((v,i)=>bytes[i]===v) || !signed.signatures[0]?.some(Boolean)) throw new Error();
        const id=bs58.encode(signed.signatures[0]);
        localStorage.setItem(key,id);
        setBuyer(order.wallet);
        setReceipt(id);
        setStatus('Awaiting confirmation. Do not repeat your order.');
        sent=true;
        const signature=await connection.sendRawTransaction(signed.serialize(),{skipPreflight:false,maxRetries:2,preflightCommitment:'confirmed'});
        if(signature!==id) throw new Error();
        const confirmation=await confirmPortfolioPurchase(connection,signature,order.lifetime.lastValidBlockHeight);
        if(!confirmation.err) {
          setConfirmed(true);
          setAvailability('ready');
        }
        setStatus(confirmation.err ? 'Transaction failed. Network fees may apply.' :
          end===rows.length ? 'Portfolio purchase confirmed.' : 'Group confirmed. Review the next group separately.');
      });
    } catch {
      setStatus(sent ? 'Confirmation unavailable. Check the transaction before placing another order.'
        : 'Order cancelled or expired before submission. Review fresh prices.');
    } finally {setBusy(false)}
  }

  return <>
    <label className="tour-budget">Total budget · USDC
      <input placeholder="0.00" inputMode="decimal" value={budget} disabled={frozen}
        onChange={e=>{setBudget(e.target.value);setOrder(undefined);setStatus('')}}/>
    </label>
    {account && <div className="order-presets">{['50','100','250','500'].map(amount=>
      <button key={amount} disabled={frozen} aria-pressed={budget===amount}
        onClick={()=>{setBudget(amount);setOrder(undefined);setStatus('')}}>{amount} USDC</button>)}</div>}
    <small>Includes 0.5% platform fee{plan && ' · '+units(plan.fee)+' USDC'}. Slippage limit 0.5% per swap.</small>
    {budget && !plan && <p role="alert">Use up to two decimals and enough USDC for every holding and its fee.</p>}
    {rows.length>1 && <label className="tour-budget">Holdings per transaction
      <select disabled={busy || !!receipt || confirmed || wrongWallet} value={size}
        onChange={e=>{setSize(Number(e.target.value));setOrder(undefined);setStatus('')}}>
        {Array.from({length:Math.min(5,rows.length)},(_,i)=><option key={i} value={i+1}>{i+1}</option>)}
      </select>
    </label>}
    {split && <div className="batch-notice">
      <b>Holdings {start+1}–{end} of {rows.length}{batch && ' · '+units(batch.total)+' USDC'}</b>
      <small>{Math.ceil((rows.length-(confirmed ? end : start))/size)} remaining transactions. Approve each separately. Earlier purchases remain final if you stop or a later transaction fails. Progress is kept on this page only.</small>
    </div>}
    <div className="tour-list" ref={listRef} style={{position:"relative"}}>{rows.map(({mint,weight},i)=>
      <div className="tour-row" key={mint}>
        {split && <small>{i<start || (confirmed && i<end) ? 'Confirmed' : i<end ? 'This transaction' : 'Later'}</small>}
        {symbols && <b>{symbols[i]}</b>}<code>{mint}</code><strong>{weight}%</strong>
        {(account || split) && plan && <small>{units(plan.legs[i].amount)} USDC</small>}
        {order && i>=start && i<end && <small>Minimum received · {order.rows[i-start].scaled ? order.rows[i-start].minimum+' base units (scaled token)' : units(BigInt(order.rows[i-start].minimum),order.rows[i-start].decimals)}</small>}
      </div>)}</div>
    {availability==='fee-account-missing' && !order && !receipt && <p>
      The platform USDC fee account is not initialized yet. The first purchase can create it (one-time SOL rent shown before signing), which may trigger an extra wallet warning until initialized.
    </p>}
    {order && <p>Pay {units(order.total)} USDC plus up to {units(BigInt(order.solCost),9)} SOL for network fees and {order.newAccounts} new token accounts.
      {order.feeAccountRent>0 && <> This includes {units(BigInt(order.feeAccountRent),9)} SOL to create the platform USDC fee account.</>}
      {' '}Wallet <code>{order.wallet}</code></p>}
    {wrongWallet ? <p>Reconnect the original buyer wallet to continue.</p> : receipt ? <>
      <a className="tour-action" target="_blank" rel="noopener noreferrer" href={'https://solscan.io/tx/'+encodeURIComponent(receipt)}>Check transaction ↗</a>
      <button className="tour-clear" disabled={busy} onClick={()=>{
        if(localStorage.getItem(key)===receipt) localStorage.removeItem(key);
        setReceipt('');setStatus('');
        if(confirmed && end<rows.length) setStart(end);
        else if(confirmed || !buyer) {setBudget('');setStart(0);setBuyer('');}
        setConfirmed(false);
      }}>{confirmed && end<rows.length ? 'Continue to next group' : 'I checked the result · Clear receipt'}</button>
    </> : confirmed ? <p>Check your wallet history before starting a new purchase.</p> : !available ? <>
      <p role="status">{availability ? unavailableMessages[availability] : 'Checking mainnet availability…'}</p>
      {availability && <button className="tour-action" onClick={()=>{
        setAvailability(undefined);
        setAvailabilityAttempt(attempt=>attempt+1);
      }}>Retry mainnet check</button>}
    </>
      : !wallet ? account ? <p>Connect your wallet above to review the order.</p> : <button className="tour-action" onClick={()=>setVisible(true)}>Connect wallet</button>
      : !signTransaction || !navigator.locks ? <p>Use a wallet with transaction signing and a browser with Web Locks.</p>
      : <button className="tour-action" disabled={busy || !plan} onClick={order ? buy : review}>
          {order ? (split ? 'Buy this group · ' : 'Buy in One Click · ')+units(order.total)+' USDC'
            : split ? 'Review this group' : 'Review portfolio'}
        </button>}
    {status && <p role="status">{status}</p>}
  </>;
}
