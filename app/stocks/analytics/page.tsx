'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import DashboardShell from '@/components/DashboardShell';
import type { TokenizedStock } from '@/types/tokenizedStocks';

interface AnalyticsPayload {
  topGainers: TokenizedStock[];
  topLosers: TokenizedStock[];
  mostTraded: TokenizedStock[];
  largestByMarketCap: TokenizedStock[];
  mostLiquid: TokenizedStock[];
  coverageLimitations: string[];
  checkedAt: number;
  sourceStatus: string;
  error?: string;
}

function value(asset: TokenizedStock, field: 'volume24hUsd' | 'marketCapUsd' | 'liquidityUsd'): string {
  const value = asset[field];
  if (value === null) return 'N/A';
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(2)}K`;
  return `$${value.toFixed(2)}`;
}

function Table({ title, assets, metric }: { title: string; assets: TokenizedStock[]; metric?: 'volume24hUsd' | 'marketCapUsd' | 'liquidityUsd' }) {
  return (
    <section className="overflow-hidden rounded-lg border border-[#2c2b2d] bg-[#161618]">
      <div className="border-b border-[#2c2b2d] px-4 py-3 text-sm font-semibold text-white">{title}</div>
      {assets.length === 0 ? (
        <div className="p-8 text-center text-xs text-[#aaa8ac]">N/A — no verified source coverage.</div>
      ) : (
        <div className="divide-y divide-[#2c2b2d]/60">
          {assets.map((asset) => (
            <Link key={asset.mintAddress} href={`/stocks/${asset.mintAddress}`} className="flex items-center justify-between px-4 py-3 text-xs hover:bg-[#111e30]">
              <span className="text-[#c6c1be]">{asset.companyName} <span className="text-[#aaa8ac]">{asset.tokenTicker}</span></span>
              <span className="font-mono text-white">
                {metric ? value(asset, metric) : asset.change24hPct === null ? 'N/A' : `${asset.change24hPct.toFixed(2)}%`}
              </span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

export default function StockAnalyticsPage() {
  const [payload, setPayload] = useState<AnalyticsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/stocks/analytics', { cache: 'no-store' })
      .then(async (response) => {
        const next = await response.json();
        if (!response.ok) throw new Error(next.error || 'Unable to load analytics');
        setPayload(next);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load analytics'));
  }, []);

  return (
    <DashboardShell title="Stock Market Analytics">
      <main className="min-h-screen p-4 md:p-6">
        <div className="mx-auto max-w-[1500px] space-y-5">
          <header>
            <p className="text-xs uppercase tracking-[0.16em] text-[#ff883c]">Market Analytics</p>
            <h1 className="mt-1 text-2xl font-bold text-white">Tokenized Equity Rankings</h1>
          </header>
          {error && <div role="alert" className="rounded-md border border-[#713842] bg-[#24151a] p-3 text-sm text-[#f4a6a6]">{error}</div>}
          {payload?.coverageLimitations?.length ? (
            <div className="rounded-lg border border-[#503f20] bg-[#18150e] p-4 text-xs text-[#b2a98f]">
              {payload.coverageLimitations.map((item) => <p key={item}>{item}</p>)}
            </div>
          ) : null}
          {payload ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              <Table title="Top gainers · 24H" assets={payload.topGainers} />
              <Table title="Top losers · 24H" assets={payload.topLosers} />
              <Table title="Most traded · 24H" assets={payload.mostTraded} metric="volume24hUsd" />
              <Table title="Largest market cap" assets={payload.largestByMarketCap} metric="marketCapUsd" />
              <Table title="Most liquid" assets={payload.mostLiquid} metric="liquidityUsd" />
            </div>
          ) : !error ? (
            <div role="status" className="rounded-lg border border-[#2c2b2d] bg-[#161618] p-10 text-center text-sm text-[#aaa8ac]">Loading market analytics…</div>
          ) : null}
          {payload && <p className="text-xs text-[#b9b6b4]">Source: CoinGecko / GeckoTerminal and xStocks registry · checked {new Date(payload.checkedAt).toLocaleString()} · {payload.sourceStatus}</p>}
        </div>
      </main>
    </DashboardShell>
  );
}
