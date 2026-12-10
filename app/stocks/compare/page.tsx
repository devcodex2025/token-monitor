'use client';

import { useEffect, useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import type { TokenizedStock } from '@/types/tokenizedStocks';

export default function StockComparePage() {
  const [assets, setAssets] = useState<TokenizedStock[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/stocks?limit=100', { cache: 'no-store' })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || 'Unable to load comparison candidates');
        setAssets(payload.data || []);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load comparison'));
  }, []);

  return (
    <DashboardShell title="Compare Stock Tokens">
      <main className="min-h-screen p-4 md:p-6">
        <div className="mx-auto max-w-[1500px] space-y-5">
          <header>
            <p className="text-xs uppercase tracking-[0.16em] text-[#59a7ff]">Cross-Issuer Comparison</p>
            <h1 className="mt-1 text-2xl font-bold text-white">Representations of the Same Asset</h1>
            <p className="mt-2 text-sm text-[#8e9db1]">At present only the verified Backed/xStocks issuer has resolved Solana listings.</p>
          </header>
          {error && <div role="alert" className="rounded-md border border-[#713842] bg-[#24151a] p-3 text-sm text-[#f4a6a6]">{error}</div>}
          <section className="overflow-hidden rounded-lg border border-[#1b2b3f] bg-[#101827]">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-xs">
                <thead className="border-b border-[#1b2b3f] text-[10px] uppercase text-[#718096]">
                  <tr>
                    <th className="p-3">Asset</th>
                    <th className="p-3">Issuer</th>
                    <th className="p-3 text-right">Token price</th>
                    <th className="p-3 text-right">Liquidity</th>
                    <th className="p-3 text-right">24H volume</th>
                    <th className="p-3 text-right">Premium / discount</th>
                    <th className="p-3">Backing</th>
                  </tr>
                </thead>
                <tbody>
                  {assets.map((asset) => (
                    <tr key={asset.mintAddress} className="border-b border-[#1b2b3f]/60">
                      <td className="p-3 text-white">{asset.companyName} · {asset.underlyingTicker}</td>
                      <td className="p-3 text-[#aab8ca]">{asset.issuer.name}</td>
                      <td className="p-3 text-right">{asset.tokenPriceUsd === null ? 'N/A' : `$${asset.tokenPriceUsd.toFixed(2)}`}</td>
                      <td className="p-3 text-right">{asset.liquidityUsd === null ? 'N/A' : `$${asset.liquidityUsd.toFixed(2)}`}</td>
                      <td className="p-3 text-right">{asset.volume24hUsd === null ? 'N/A' : `$${asset.volume24hUsd.toFixed(2)}`}</td>
                      <td className="p-3 text-right text-[#718096]">N/A</td>
                      <td className="p-3 text-[#aab8ca]">{asset.backingModel}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </main>
    </DashboardShell>
  );
}
