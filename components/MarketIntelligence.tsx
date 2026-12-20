'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { MetricGridSkeleton, OrbLoader } from '@/components/Preloader';

type ApplicationTab = 'live' | 'early-radar' | 'wallet-radar' | 'analytics';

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

interface MarketIntelligenceProps {
  onSelectTab: (tab: ApplicationTab) => void;
}

export default function MarketIntelligence({ onSelectTab }: MarketIntelligenceProps) {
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
  const cards: (
    | {
        kind: 'link';
        title: string;
        description: string;
        label: string;
        href: string;
      }
    | {
        kind: 'tab';
        title: string;
        description: string;
        label: string;
        tab: Exclude<ApplicationTab, 'analytics' | 'early-radar'>;
      }
  )[] = [
    {
      kind: 'link',
      title: 'Discovery',
      description: 'New and trending Solana pools in the configured liquidity corridor.',
      label: 'Open Discovery',
      href: '/analytics/discovery',
    },
    {
      kind: 'tab',
      title: 'Live Monitor',
      description: 'Real-time Helius transaction monitoring and live token tracking.',
      label: 'Open Monitor',
      tab: 'live' as const,
    },
    {
      kind: 'tab',
      title: 'Wallet & Token Radar',
      description: 'Liquidity, pool migration, slippage, and one-click token checks.',
      label: 'Open Radar',
      tab: 'wallet-radar' as const,
    },
  ];

  return (
    <section className="space-y-5 pb-24">
      <header className="terminal-panel p-5">
        <p className="text-xs uppercase tracking-wider text-terminal-success">
          Solana Analytics
        </p>
        <h2 className="mt-1 text-xl font-bold text-terminal-text">Market Intelligence</h2>
        <p className="mt-2 max-w-2xl text-sm text-terminal-muted">
          Follow how new and trending Solana pools move through the liquidity filter and the
          <a className="text-terminal-link" href="/early-radar"> Early Radar checks</a>. The counts describe the current
          CoinGecko or GeckoTerminal sample. They cover only the pools scanned at the time shown.
        </p>
      </header>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-terminal-danger/40 bg-terminal-danger/10 p-4 text-sm text-terminal-danger"
        >
          {error}
        </div>
      )}

      {!discovery && !error ? (
        <div className="space-y-3">
          <OrbLoader state="connecting" size={20} label="Scanning Solana analytics sample…" />
          <MetricGridSkeleton count={4} />
        </div>
      ) : (
      <section aria-label="Market analytics summary" className="grid grid-cols-2 gap-3 md:grid-cols-4 tm-fade-in">
        {[
          ['Pools scanned', meta?.scannedPools],
          ['Liquidity corridor', meta?.corridorPools],
          ['Strict signals', meta?.passedCount],
          ['Candidates evaluated', meta?.evaluatedPools],
        ].map(([label, value]) => (
          <div key={String(label)} className="terminal-panel p-4">
            <div className="text-[11px] uppercase tracking-wider text-terminal-muted">
              {label}
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-terminal-text">
              {value ?? '—'}
            </div>
          </div>
        ))}
      </section>
      )}

      <section aria-label="Related application sections" className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {cards.map((card) => {
          const className =
            'terminal-panel block h-full p-5 text-left transition-colors hover:border-terminal-success/50';
          const content = (
            <>
              <h2 className="font-bold text-terminal-text">{card.title}</h2>
              <p className="mt-2 min-h-12 text-sm text-terminal-muted">{card.description}</p>
              <span className="mt-4 inline-block text-xs font-semibold text-terminal-success">
                {card.label} →
              </span>
            </>
          );

          return card.kind === 'link' ? (
            <Link key={card.title} href={card.href} className={className}>
              {content}
            </Link>
          ) : (
            <button
              key={card.title}
              type="button"
              onClick={() => onSelectTab(card.tab)}
              className={className}
            >
              {content}
            </button>
          );
        })}
      </section>

      {meta && (
        <footer className="flex flex-wrap items-center justify-between gap-2 text-xs text-terminal-muted">
          <span>
            Source: {meta.dataSource} · Updated {new Date(meta.generatedAt).toLocaleString()}
          </span>
          <span>{meta.cached ? 'Cached sample' : 'Fresh sample'}</span>
          <span>Market &amp; Onchain Data powered by CoinGecko API</span>
        </footer>
      )}
    </section>
  );
}
