'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import DashboardShell from '@/components/DashboardShell';

interface DiscoveryPayload {
  signals?: unknown[];
  candidates?: unknown[];
  meta?: {
    scannedPools: number;
    corridorPools: number;
    evaluatedPools: number;
    passedCount: number;
    dataSource: string;
    generatedAt: number;
    cached: boolean;
  };
}

export default function AnalyticsPage() {
  const [discovery, setDiscovery] = useState<DiscoveryPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/analytics/discovery')
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || 'Failed to load analytics');
        setDiscovery(payload);
      })
      .catch((cause) =>
        setError(cause instanceof Error ? cause.message : 'Failed to load analytics')
      );
  }, []);

  const meta = discovery?.meta;

  return (
    <DashboardShell title="Market Intelligence">
      <main className="min-h-screen p-4 md:p-6">
      <div className="mx-auto max-w-[1500px] space-y-5">
        <header className="terminal-panel p-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-xs uppercase tracking-wider text-terminal-success">
                Solana Analytics
              </p>
              <h1 className="mt-1 text-2xl font-bold text-white">Market Intelligence</h1>
              <p className="mt-2 max-w-2xl text-sm text-terminal-muted">
                Covered onchain Solana sample from available CoinGecko/GeckoTerminal data,
                with explicit timestamps and source attribution.
              </p>
            </div>
            <Link
              href="/"
              className="terminal-button-secondary text-center text-xs"
            >
              Back to Monitor
            </Link>
          </div>
        </header>

        {error && (
          <div className="rounded-lg border border-terminal-danger/40 bg-terminal-danger/10 p-4 text-sm text-terminal-danger">
            {error}
          </div>
        )}

        <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            ['Pools scanned', meta?.scannedPools],
            ['Liquidity corridor', meta?.corridorPools],
            ['Strict signals', meta?.passedCount],
            ['Candidates evaluated', meta?.evaluatedPools],
          ].map(([label, value]) => (
            <div
              key={String(label)}
              className="terminal-panel p-4"
            >
              <div className="text-[11px] uppercase tracking-wider text-terminal-muted">
                {label}
              </div>
              <div className="mt-1 font-mono text-xl font-bold text-white">
                {value ?? '—'}
              </div>
            </div>
          ))}
        </section>

        <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {[
            {
              title: 'Discovery',
              description: 'New and trending Solana pools in the configured liquidity corridor.',
              href: '/analytics/discovery',
              label: 'Open Discovery',
            },
            {
              title: 'Existing Monitor',
              description: 'Real-time Helius transaction monitoring and live token tracking.',
              href: '/',
              label: 'Open Monitor',
            },
            {
              title: 'Wallet & Token Radar',
              description: 'Liquidity, pool migration, slippage, and one-click token checks.',
              href: '/#wallet-radar',
              label: 'Open Radar',
            },
          ].map((item) => (
            <Link
              key={item.title}
              href={item.href}
              className="terminal-panel p-5 transition-colors hover:border-terminal-success/50"
            >
              <h2 className="font-bold text-white">{item.title}</h2>
              <p className="mt-2 min-h-12 text-sm text-terminal-muted">
                {item.description}
              </p>
              <span className="mt-4 inline-block text-xs font-semibold text-terminal-success">
                {item.label} →
              </span>
            </Link>
          ))}
        </section>

        {meta && (
          <footer className="flex flex-wrap items-center justify-between gap-2 text-xs text-terminal-muted">
            <span>
              Source: {meta.dataSource} · Updated{' '}
              {new Date(meta.generatedAt).toLocaleString()}
            </span>
            <span>{meta.cached ? 'Cached sample' : 'Fresh sample'}</span>
            <span>Market &amp; Onchain Data powered by CoinGecko API</span>
          </footer>
        )}
      </div>
      </main>
    </DashboardShell>
  );
}
