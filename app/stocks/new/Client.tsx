'use client';

import { StockLogo } from '@/components/AssetLogo';

import { useEffect, useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import type { TokenizedStock } from '@/types/tokenizedStocks';

export default function NewListingsPage() {
  const [period, setPeriod] = useState('all');
  const [assets, setAssets] = useState<TokenizedStock[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/stocks/new?period=${period}`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || 'Unable to load listings');
        setAssets(payload.data || []);
        setError(null);
      })
      .catch((err) => {
        if (!(err instanceof DOMException && err.name === 'AbortError')) {
          setError(err instanceof Error ? err.message : 'Unable to load listings');
        }
      });
    return () => controller.abort();
  }, [period]);

  return (
    <DashboardShell title="New Stock Listings">
      <main className="min-h-screen p-4 md:p-6">
        <div className="mx-auto max-w-[1500px] space-y-5">
          <header>
            <p className="text-xs uppercase tracking-[0.16em] text-terminal-accent">Issuance Feed</p>
            <h1 className="mt-1 text-2xl font-bold text-white">New Listings</h1>
          </header>
          <div className="flex flex-wrap gap-2">
            {[
              ['today', 'Today'],
              ['7d', 'Last 7 days'],
              ['30d', 'Last 30 days'],
              ['all', 'All time'],
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setPeriod(value)}
                className={`rounded-md border px-3 py-2 text-xs ${
                  period === value
                    ? 'border-[#2d73c7] bg-terminal-tint text-terminal-link'
                    : 'border-terminal-line text-[#91a0b3]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {error && (
            <div role="alert" className="rounded-md border border-[#713842] bg-[#24151a] p-3 text-sm text-[#f4a6a6]">
              {error}
            </div>
          )}
          <section className="rounded-lg border border-[#503f20] bg-[#18150e] p-5 text-sm text-[#b2a98f]">
            Listing creation dates and first-trading/first-liquidity timestamps are unavailable.
            These values are not inferred from current pool discovery.
          </section>
          <section className="overflow-hidden rounded-lg border border-terminal-border bg-terminal-panel">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1050px] text-left text-xs">
                <thead className="border-b border-terminal-border text-[10px] uppercase text-terminal-muted">
                  <tr>
                    <th className="p-3">Asset</th>
                    <th className="p-3">Issuer</th>
                    <th className="p-3">Mint</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Current price</th>
                    <th className="p-3 text-right">Liquidity</th>
                    <th className="p-3 text-right">24H volume</th>
                  </tr>
                </thead>
                <tbody>
                  {assets.map((asset) => (
                    <tr key={asset.mintAddress} className="border-b border-terminal-border/60">
                      <td className="p-3 text-white"><a href={`/stocks/${asset.mintAddress}`}><StockLogo asset={asset}/> {asset.companyName} · {asset.tokenTicker}</a></td>
                      <td className="p-3 text-terminal-secondary">{asset.issuer.name}</td>
                      <td className="p-3 font-mono text-terminal-link">
                        <a href={`/stocks/${asset.mintAddress}`}>{asset.mintAddress.slice(0, 5)}…{asset.mintAddress.slice(-5)}</a>
                      </td>
                      <td className="p-3 text-[#63d7a0]">Verified mint / {asset.stale ? 'market data unavailable' : 'market data available'}</td>
                      <td className="p-3 text-right">{asset.tokenPriceUsd === null ? 'N/A' : `$${asset.tokenPriceUsd.toFixed(2)}`}</td>
                      <td className="p-3 text-right">{asset.liquidityUsd === null ? 'N/A' : `$${asset.liquidityUsd.toFixed(2)}`}</td>
                      <td className="p-3 text-right">{asset.volume24hUsd === null ? 'N/A' : `$${asset.volume24hUsd.toFixed(2)}`}</td>
                    </tr>
                  ))}
                  {assets.length === 0 && (
                    <tr><td colSpan={7} className="p-10 text-center text-terminal-muted">No date-verified listings are available for this period.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </main>
    </DashboardShell>
  );
}
