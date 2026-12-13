'use client';

import { useEffect, useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import type { StockIssuer } from '@/types/tokenizedStocks';

interface IssuerRow {
  issuer: StockIssuer;
  assets: number;
  activeAssets: number;
  marketCapUsd: number | null;
  volume24hUsd: number | null;
  liquidityUsd: number | null;
  marketCapCount: number;
  volumeCount: number;
  liquidityCount: number;
}

function usd(value: number | null): string {
  if (value === null) return 'N/A';
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(2)}K`;
  return `$${value.toFixed(2)}`;
}

export default function IssuersPage() {
  const [issuers, setIssuers] = useState<IssuerRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/stocks/issuers', { cache: 'no-store' })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || 'Unable to load issuers');
        setIssuers(payload.issuers || []);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load issuers'));
  }, []);

  return (
    <DashboardShell title="Stock Issuers">
      <main className="min-h-screen p-4 md:p-6">
        <div className="mx-auto max-w-[1500px] space-y-5">
          <header>
            <p className="text-xs uppercase tracking-[0.16em] text-terminal-accent">Issuer Intelligence</p>
            <h1 className="mt-1 text-2xl font-bold text-white">Verified Issuers</h1>
          </header>
          {error && (
            <div role="alert" className="rounded-md border border-[#713842] bg-[#24151a] p-3 text-sm text-[#f4a6a6]">{error}</div>
          )}
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {issuers.map((row) => (
              <article key={row.issuer.slug} className="rounded-lg border border-terminal-border bg-terminal-panel p-5">
                <h2 className="font-semibold text-white">{row.issuer.name}</h2>
                <p className="mt-1 text-xs text-terminal-muted">{row.issuer.platform}</p>
                <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
                  <div><dt className="text-terminal-muted">Issued assets</dt><dd className="mt-1 text-white">{row.assets}</dd></div>
                  <div><dt className="text-terminal-muted">Assets with market data</dt><dd className="mt-1 text-white">{row.activeAssets}</dd></div>
                  <div><dt className="text-terminal-muted">Market cap</dt><dd className="mt-1 text-terminal-secondary">{usd(row.marketCapUsd)}{row.marketCapCount < row.assets ? ' (partial)' : ''}</dd></div>
                  <div><dt className="text-terminal-muted">24H volume</dt><dd className="mt-1 text-terminal-secondary">{usd(row.volume24hUsd)}{row.volumeCount < row.assets ? ' (partial)' : ''}</dd></div>
                  <div><dt className="text-terminal-muted">Liquidity</dt><dd className="mt-1 text-terminal-secondary">{usd(row.liquidityUsd)}{row.liquidityCount < row.assets ? ' (partial)' : ''}</dd></div>
                  <div><dt className="text-terminal-muted">Backing</dt><dd className="mt-1 text-terminal-secondary">{row.issuer.backingModel}</dd></div>
                </dl>
                <div className="mt-4 flex gap-3 text-xs">
                  {row.issuer.website && <a href={row.issuer.website} target="_blank" rel="noreferrer" className="text-terminal-link">Official website</a>}
                  {row.issuer.documentationUrl && <a href={row.issuer.documentationUrl} target="_blank" rel="noreferrer" className="text-terminal-link">Documentation</a>}
                </div>
              </article>
            ))}
          </div>
          {issuers.length === 0 && !error && (
            <div className="rounded-lg border border-terminal-border bg-terminal-panel p-10 text-center text-sm text-terminal-muted">
              No verified issuer is currently available.
            </div>
          )}
        </div>
      </main>
    </DashboardShell>
  );
}
