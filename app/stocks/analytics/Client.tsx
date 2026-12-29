'use client';

import { StockLogo } from '@/components/AssetLogo';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import DashboardShell from '@/components/DashboardShell';
import { PreloaderPanel } from '@/components/Preloader';
import type { TokenizedStock } from '@/types/tokenizedStocks';

import type { distribution } from '@/lib/stockAnalytics';

interface AnalyticsPayload {
  issuerMarketShare: ReturnType<typeof distribution>;
  categoryDistribution: ReturnType<typeof distribution>;
  sampleSize: number;
  priced: number;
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
    <section className="overflow-hidden rounded-lg border border-terminal-border bg-terminal-panel">
      <div className="border-b border-terminal-border px-4 py-3 text-sm font-semibold text-white">{title}</div>
      {assets.length === 0 ? (
        <div className="p-8 text-center text-xs text-terminal-muted">N/A — no verified source coverage.</div>
      ) : (
        <div className="divide-y divide-terminal-border/60">
          {assets.map((asset) => (
            <Link key={asset.mintAddress} href={`/stocks/${asset.mintAddress}`} className="flex items-center justify-between px-4 py-3 text-xs hover:bg-[#111e30]">
              <span className="flex items-center gap-2 text-terminal-secondary"><StockLogo asset={asset}/>{asset.companyName} <span className="text-terminal-muted">{asset.tokenTicker}</span></span>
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
            <p className="text-xs uppercase tracking-[0.16em] text-terminal-accent">Market Analytics</p>
            <h1 className="mt-1 text-2xl font-bold text-white">Tokenized Equity Rankings</h1>
          </header>
          {error && <div role="alert" className="rounded-md border border-[#713842] bg-[#24151a] p-3 text-sm text-[#f4a6a6]">{error}</div>}
          {payload?.coverageLimitations?.length ? (
            <div className="rounded-lg border border-[#503f20] bg-[#18150e] p-4 text-xs text-[#b2a98f]">
              {payload.coverageLimitations.map((item) => <p key={item}>{item}</p>)}
            </div>
          ) : null}
          {payload && (
            <section className="terminal-panel p-4 text-sm">
              <h2 className="font-semibold">Catalog composition by listing count</h2>
              <p className="my-2 text-terminal-muted">{payload.priced} of {payload.sampleSize} listings have a current price. Categories are inferred from product names.</p>
              <div className="grid gap-6 md:grid-cols-2">
                {[payload.issuerMarketShare, payload.categoryDistribution].map((rows, index) => (
                  <div key={index}>
                    <h3 className="mb-2 text-terminal-secondary">{index ? 'Product category' : 'Issuer'}</h3>
                    {!rows.length && <p>No listings in this sample.</p>}
                    {rows.map(row => (
                      <div key={row.label} className="mb-2">
                        <div className="flex justify-between gap-2">
                          <span>{row.label}</span>
                          <span className="font-mono">{row.count} ({row.share.toFixed(1)}%)</span>
                        </div>
                        <div className="mt-1 h-1 rounded bg-terminal-success" style={{ width: row.share + '%' }} />
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </section>
          )}
          {payload ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              <Table title="Top gainers · 24H" assets={payload.topGainers} />
              <Table title="Top losers · 24H" assets={payload.topLosers} />
              <Table title="Most traded · 24H" assets={payload.mostTraded} metric="volume24hUsd" />
              <Table title="Largest market cap" assets={payload.largestByMarketCap} metric="marketCapUsd" />
              <Table title="Most liquid" assets={payload.mostLiquid} metric="liquidityUsd" />
            </div>
          ) : !error ? (
            <PreloaderPanel
              state="working"
              title="Loading tokenized equity rankings"
              subtitle="Ranking verified Solana tokenized stocks by gainers, losers, volume, and liquidity..."
              variant="cards"
              rows={3}
            />
          ) : null}
          {payload && <p className="text-xs text-terminal-secondary">Source: CoinGecko / GeckoTerminal and xStocks registry · checked {new Date(payload.checkedAt).toLocaleString()} · {payload.sourceStatus}</p>}
        </div>
      </main>
    </DashboardShell>
  );
}
