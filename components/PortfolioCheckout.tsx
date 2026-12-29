'use client';

import { useEffect, useRef, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import bs58 from 'bs58';
import { allocatePortfolio, feeAddress, preparePortfolio } from '@/lib/portfolioSwap';
import type { WeightedImportRow } from '@/lib/portfolioImportFormat';

type Order = Awaited<ReturnType<typeof preparePortfolio>>;
const units = (n: bigint, decimals=6) => {
  const scale = 10n**BigInt(decimals);
  const fraction = String(n%scale).padStart(decimals,'0').replace(/0+$/,'');
  return String(n/scale)+(fraction ? '.'+fraction : '');
};

export default function PortfolioCheckout({rows,symbols,account}:{account?:boolean; rows: WeightedImportRow[]; symbols?: string[]}) {
  const {connection} = useConnection();
  const {publicKey,signTransaction} = useWallet();
  const {setVisible} = useWalletModal();
  const wallet = publicKey?.toBase58();
  const [budget,setBudget]=useState('');
  const [order,setOrder]=useState<Order>();
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState('');
  const [receipt,setReceipt]=useState('');
  const [available,setAvailable]=useState<boolean>();
  const key='tm:portfolio-order:'+wallet;
  const active = useRef(true);
  useEffect(()=>{
    active.current=true;
    const controller=new AbortController();
    setOrder(undefined);
    setStatus('');
    setReceipt('');
    setAvailable(undefined);
    if(wallet) {
      try { setReceipt(localStorage.getItem(key) || ''); }
      catch { setStatus('Allow local storage to protect pending orders.'); }
    }
    connection.getAccountInfo(feeAddress,'confirmed').then(info=>{
      if(!controller.signal.aborted) setAvailable(Boolean(info));
    }).catch(()=>{if(!controller.signal.aborted) setAvailable(false)});
    return ()=>{active.current=false;controller.abort()};
  },[connection,key,wallet]);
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

  async function review() {
    if(!publicKey || busy || !available) return;
    setBusy(true);
    setStatus('Checking every swap and simulating the full transaction…');
    try {
      const quote=await preparePortfolio(connection,publicKey,rows,budget);
      setOrder(quote);
      setStatus('');
    } catch(error) {
      setStatus(error instanceof Error && /^(Use |The USDC|This checkout|Portfolio |Insufficient |Enter |USDC |Swap |Quote |Network |A verified)/.test(error.message)
        ? error.message : 'No verified route for the entire portfolio. No order sent.');
    } finally {setBusy(false)}
  }

  async function buy() {
    if(!order || order.wallet!==wallet || !signTransaction || busy || !available) return;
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
        setReceipt(id);
        setStatus('Awaiting confirmation. Do not repeat your order.');
        sent=true;
        const signature=await connection.sendRawTransaction(signed.serialize(),{skipPreflight:false,maxRetries:2,preflightCommitment:'confirmed'});
        if(signature!==id) throw new Error();
        const confirmation=await connection.confirmTransaction({...order.lifetime,signature},'confirmed');
        setStatus(confirmation.value.err ? 'Transaction failed. Network fees may apply.' : 'Portfolio purchase confirmed.');
      });
    } catch {
      setStatus(sent ? 'Confirmation unavailable. Check the transaction before placing another order.'
        : 'Order cancelled or expired before submission. Review fresh prices.');
    } finally {setBusy(false)}
  }

  return <>
    <label className="tour-budget">Total budget · USDC
      <input placeholder="0.00" inputMode="decimal" value={budget} disabled={busy || !!receipt}
        onChange={e=>{setBudget(e.target.value);setOrder(undefined);setStatus('')}}/>
    </label>
    {account && <div className="order-presets">{['50','100','250','500'].map(amount=>
      <button key={amount} disabled={busy || !!receipt} aria-pressed={budget===amount}
        onClick={()=>{setBudget(amount);setOrder(undefined);setStatus('')}}>{amount} USDC</button>)}</div>}
    <small>Includes 0.5% platform fee{plan && ' · '+units(plan.fee)+' USDC'}. Slippage limit 0.5% per swap.</small>
    <div className="tour-list">{rows.map(({mint,weight},i)=>
      <div className="tour-row" key={mint}>
        {symbols && <b>{symbols[i]}</b>}<code>{mint}</code><strong>{weight}%</strong>
        {account && plan && <small>{units(plan.legs[i].amount)} USDC</small>}
        {order && <small>Minimum received · {order.rows[i].scaled ? order.rows[i].minimum+' base units (scaled token)' : units(BigInt(order.rows[i].minimum),order.rows[i].decimals)}</small>}
      </div>)}</div>
    {order && <p>Pay {units(order.total)} USDC plus {units(BigInt(order.solCost),9)} SOL for network fees and {order.newAccounts} new token accounts. Wallet <code>{order.wallet}</code></p>}
    {receipt ? <>
      <a className="tour-action" target="_blank" rel="noopener noreferrer" href={'https://solscan.io/tx/'+encodeURIComponent(receipt)}>Check transaction ↗</a>
      <button className="tour-clear" disabled={busy} onClick={()=>{
        if(localStorage.getItem(key)===receipt) localStorage.removeItem(key);
        setReceipt('');setStatus('');setBudget('');
      }}>I checked the result · Clear receipt</button>
    </> : !available ? <p role="status">{available===false
      ? 'Purchases paused. The USDC fee account could not be verified.' : 'Checking mainnet availability…'}</p>
      : !wallet ? account ? <p>Connect your wallet above to review the order.</p> : <button className="tour-action" onClick={()=>setVisible(true)}>Connect wallet</button>
      : !signTransaction || !navigator.locks ? <p>Use a wallet with transaction signing and a browser with Web Locks.</p>
      : <button className="tour-action" disabled={busy || !plan} onClick={order ? buy : review}>
          {order ? 'Buy in One Click · '+units(order.total)+' USDC' : 'Review portfolio'}
        </button>}
    {status && <p role="status">{status}</p>}
  </>;
}
