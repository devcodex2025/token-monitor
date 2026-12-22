'use client';

import { useState } from 'react';
import type { AccumulationRadarResponse, WalletAuditResponse } from '@/types/coingecko';

export default function RadarSnapshot({ data, address }: { data: AccumulationRadarResponse; address?: string }) {
  const [wallet, setWallet] = useState<WalletAuditResponse>();
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const check = async () => {
    if (!address) return;
    setStatus('loading');
    try {
      const res = await fetch('/api/cg/wallet-audit', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ walletAddress: address, summaryOnly: true }),
      });
      if (!res.ok) throw new Error();
      const payload: WalletAuditResponse = await res.json();
      if (payload.walletAddress !== address || !Array.isArray(payload.tokens)) throw new Error();
      setWallet(payload);
      setStatus('idle');
    } catch { setWallet(undefined); setStatus('error'); }
  };
  const watch = data.candidates.filter(c => c.stage === 'expanded');
  return <section className="rounded-lg border border-terminal-line p-3 text-xs">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h3 className="font-semibold text-terminal-text">Scan snapshot &amp; holdings</h3>
      <a className="text-terminal-link" href="/reports">Signal history →</a>
    </header>
    <div className="my-3 flex flex-wrap items-center gap-2">
      <span className="text-terminal-warning">Watch Closely · {watch.length}</span>
      {watch.slice(0, 4).map(c => <a key={c.poolAddress} href={'/tokens/' + c.tokenAddress}
        className="max-w-full truncate rounded border border-terminal-warning/40 px-2 py-1 text-terminal-warning">
        {c.tokenSymbol} · 3/4</a>)}
      <span className="text-terminal-muted">Only complete checks qualify.</span>
    </div>
    <div className="tabular-nums">
      <div className="hidden grid-cols-7 gap-2 py-2 text-terminal-muted lg:grid">
        {['Pool token','Checks','1h buys / sells','1h buyers','Buys / buyer','6h drift','Held units'].map(t => <span key={t}>{t}</span>)}
      </div>
      {data.candidates.map(c => {
        const m = c.metrics;
        const held = wallet?.tokens.find(t => t.mint === c.tokenAddress);
        const values = [
          ['1h buys / sells', m.availability.flow1h ? m.h1Buys + ' / ' + m.h1Sells : 'N/A'],
          ['1h buyers', m.availability.flow1h ? m.h1Buyers : 'N/A'],
          ['Buys / buyer', c.buysPerBuyer1h?.toFixed(2) ?? 'N/A'],
          ['6h drift', m.availability.priceDrift6h ? m.priceDrift6hPct.toFixed(2) + '%' : 'N/A'],
          ['Held units', held ? held.uiAmount.toLocaleString('en-US', { maximumSignificantDigits: 7 }) : wallet ? 'Not in sample' : '—'],
        ] as const;
        return <div className="grid grid-cols-2 gap-2 border-t border-terminal-border py-2 lg:grid-cols-7" key={c.poolAddress}>
          <a className="truncate font-semibold text-terminal-link" href={c.geckoTerminalUrl}>{c.tokenSymbol} ↗</a>
          <span className="text-right lg:text-left">{c.passedCount}/4 {c.stage === 'incomplete' ? '· partial' : ''}</span>
          {values.map(([key,value]) => <div key={key} className="break-words">
            <span className="mr-2 text-terminal-muted lg:sr-only">{key}</span>{value}
          </div>)}
        </div>;
      })}
    </div>
    <div className="mt-3 flex flex-wrap gap-2 text-terminal-muted">
      {address ? <button disabled={status === 'loading'} className="text-terminal-link" onClick={check}>
        {status === 'loading' ? 'Checking holdings…' : 'Check connected wallet'}
      </button> : 'Connect a wallet to check holdings.'}
      {status === 'error' && <span role="alert">Holdings unavailable.</span>}
      {wallet && <span>{wallet.tokens.length} holdings checked · {new Date(wallet.meta.generatedAt).toLocaleString()}
        {wallet.meta.nextOffset != null && ' · Partial wallet sample'}</span>}
      {['unavailable','stale'].includes(data.meta.history) && <span>History capture unavailable for this scan.</span>}
    </div>
  </section>;
}
