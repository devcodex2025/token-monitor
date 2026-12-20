'use client';

import { StockLogo } from '@/components/AssetLogo';

import { useEffect, useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { OrbLoader } from '@/components/Preloader';
import type { TokenizedStock } from '@/types/tokenizedStocks';

function usd(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return 'N/A';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 4 }).format(value);
}

export default function StockComparePage() {
  const [query, setQuery] = useState('');
  const [candidates, setCandidates] = useState<TokenizedStock[]>([]);
  const [selected, setSelected] = useState<TokenizedStock[]>([]);
  const [compared, setCompared] = useState<TokenizedStock[] | null>(null);
  const [sourceTime, setSourceTime] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [comparing, setComparing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(null);
    const timer = setTimeout(() => {
      fetch(`/api/stocks?limit=30&q=${encodeURIComponent(query)}`, { cache: 'no-store', signal: controller.signal })
        .then(async (response) => { const payload = await response.json(); if (!response.ok) throw new Error(payload.error || 'Unable to load verified assets'); setCandidates(payload.data || []); })
        .catch((cause) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Unable to load verified assets'); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query]);

  const toggle = (asset: TokenizedStock) => {
    setCompared(null);
    setSelected((current) => current.some((item) => item.mintAddress === asset.mintAddress)
      ? current.filter((item) => item.mintAddress !== asset.mintAddress)
      : current.length < 4 ? [...current, asset] : current);
  };
  const compare = async () => {
    if (selected.length < 2 || selected.length > 4) return;
    setComparing(true); setError(null);
    try {
      const response = await fetch(`/api/stocks/compare?mints=${encodeURIComponent(selected.map((asset) => asset.mintAddress).join(','))}`, { cache: 'no-store' });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Unable to compare assets');
      setCompared(payload.assets); setSourceTime(payload.checkedAt);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to compare assets'); }
    finally { setComparing(false); }
  };

  return <DashboardShell title="Compare Stock Tokens"><main className="min-h-screen p-4 md:p-6"><div className="mx-auto max-w-[1500px] space-y-5">
    <header><p className="text-xs uppercase tracking-[0.16em] text-terminal-accent">Tokenized Assets</p><h1 className="mt-1 text-2xl font-bold text-white">Compare stock tokens</h1><p className="mt-2 text-sm text-[#8e9db1]">Choose two to four verified assets from the <a href="/stocks" className="text-terminal-link">Solana stock token directory</a>. Traditional reference prices and premiums are unavailable without a licensed feed.</p></header>
    <section className="rounded-lg border border-terminal-border bg-terminal-panel p-4 space-y-3">
      <label className="block text-xs text-terminal-secondary">Search verified assets<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name, ticker or mint" className="mt-1 h-10 w-full rounded-md border border-terminal-line bg-terminal-side px-3 text-sm text-white" /></label>
      <p className="text-xs text-terminal-secondary">Selected {selected.length}/4{selected.length ? `: ${selected.map((asset) => asset.tokenTicker).join(', ')}` : ''}</p>
      {loading ? <div className="py-2"><OrbLoader state="searching" size={20} label="Loading verified assets…" /></div> : candidates.length ? <div className="grid max-h-64 gap-1 overflow-y-auto md:grid-cols-2">{candidates.map((asset) => {
        const checked = selected.some((item) => item.mintAddress === asset.mintAddress);
        return <label key={asset.mintAddress} className="flex items-center gap-2 rounded px-2 py-2 text-xs text-[#cbd5e5] hover:bg-[#111e30]"><input type="checkbox" checked={checked} disabled={!checked && selected.length >= 4} onChange={() => toggle(asset)} /><StockLogo asset={asset}/><span>{asset.tokenTicker} · {asset.companyName}</span></label>;
      })}</div> : !error && <p className="text-xs text-terminal-secondary">No verified assets match this search.</p>}
      <button type="button" disabled={selected.length < 2 || comparing} onClick={() => void compare()} className="rounded-md bg-terminal-button px-4 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 inline-flex items-center gap-2">{comparing ? <OrbLoader state="solving" size={20} label="Comparing…" className="!text-white" /> : 'Compare selected assets'}</button>
    </section>
    {error && <div role="alert" className="rounded-md border border-[#713842] bg-[#24151a] p-3 text-sm text-[#f4a6a6]">{error}</div>}
    {compared && <section className="overflow-x-auto rounded-lg border border-terminal-border bg-terminal-panel"><table className="w-full min-w-[760px] text-left text-xs"><thead className="border-b border-terminal-border text-[10px] uppercase text-terminal-secondary"><tr><th scope="col" className="p-3">Asset</th><th scope="col" className="p-3">Issuer</th><th scope="col" className="p-3 text-right">Token price</th><th scope="col" className="p-3 text-right">Liquidity</th><th scope="col" className="p-3 text-right">24h volume</th><th scope="col" className="p-3 text-right">Premium</th></tr></thead><tbody>{compared.map((asset) => <tr key={asset.mintAddress} className="border-b border-terminal-border/60"><th scope="row" className="p-3 text-white"><a href={`/stocks/${encodeURIComponent(asset.mintAddress)}`}><StockLogo asset={asset}/> {asset.tokenTicker} · {asset.companyName}</a></th><td className="p-3">{asset.issuer.name}</td><td className="p-3 text-right">{usd(asset.tokenPriceUsd)}</td><td className="p-3 text-right">{usd(asset.liquidityUsd)}</td><td className="p-3 text-right">{usd(asset.volume24hUsd)}</td><td className="p-3 text-right">N/A</td></tr>)}</tbody></table><p className="p-3 text-xs text-terminal-secondary">Source: CoinGecko / GeckoTerminal and issuer registry · checked {sourceTime ? new Date(sourceTime).toLocaleString() : 'time unavailable'}. Each asset has its own observation time on its detail page.</p></section>}
  </div></main></DashboardShell>;
}
