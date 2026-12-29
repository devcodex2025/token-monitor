'use client';

import AssetLogo from '@/components/AssetLogo';
import { useEffect, useState } from 'react';
import type { AccumulationSignalItem } from '@/types/coingecko';

interface DiscoveryWidgetResponse {
  data: {
    candidates: AccumulationSignalItem[];
  };
  meta: {
    generatedAt: number;
    observedAt: number;
    cacheExpiresAt: number;
    dataSource: string;
  };
}

function formatUsd(value: number) {
  if (!Number.isFinite(value)) return 'N/A';
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  return `$${value.toFixed(0)}`;
}

export default function DiscoveryWidgetPage() {
  const [data, setData] = useState<DiscoveryWidgetResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const theme = new URLSearchParams(location.search).get('theme');
    if (theme === 'orange' || theme === 'default') document.documentElement.dataset.theme = theme;
    const controller = new AbortController();
    fetch('/api/v1/analytics/discovery', { signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) {
          throw new Error(payload.error || 'Failed to load discovery widget.');
        }
        if (!Array.isArray(payload?.data?.candidates) || !Number.isFinite(payload.meta?.observedAt)) {
          throw new Error('Discovery provider data unavailable.');
        }
        const seen = new Set<string>();
        payload.data.candidates = payload.data.candidates.filter((c: AccumulationSignalItem) => {
          if (!c.tokenAddress || seen.has(c.tokenAddress)) return false;
          seen.add(c.tokenAddress);
          return true;
        });
        setData(payload as DiscoveryWidgetResponse);
      })
      .catch((cause) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Failed to load discovery widget.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  return (
    <main className="min-h-screen bg-terminal-side p-3 font-sans text-[#e5eaf3]">
      <section className="mx-auto max-w-3xl overflow-hidden rounded-xl border border-terminal-line bg-terminal-panel">
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-terminal-line p-4">
          <div>
            <p className="text-[10px] uppercase tracking-[0.16em] text-terminal-accent">
              Token Monitor · Solana
            </p>
            <h1 className="mt-1 text-lg font-bold text-white">Token Discovery</h1>
          </div>
          <a
            href="/analytics/discovery"
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 rounded border border-[#245184] px-2.5 py-1.5 text-xs text-terminal-link hover:bg-[#142b45]"
          >
            Open dashboard ↗
          </a>
        </header>

        {loading && (
          <div className="p-8 text-center text-sm text-[#8e9db1]">
            Loading current onchain candidates…
          </div>
        )}

        {error && (
          <div role="alert" className="m-4 rounded border border-[#703b45] bg-[#2a161d] p-3 text-sm text-[#f09aa6]">
            {error}
          </div>
        )}

        {!loading && !error && data && (
          <>
            {data.data.candidates.length > 0 ? (
              <ul className="divide-y divide-terminal-line">
                {data.data.candidates.slice(0, 5).map((candidate) => (
                  <li
                    key={candidate.tokenAddress}
                    className="flex items-center justify-between gap-3 px-4 py-3"
                  >
                    <a
                      href={`/tokens/${candidate.tokenAddress}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-w-0"
                    >
                      <span className="flex items-center gap-2 truncate text-sm font-semibold text-white">
                        <AssetLogo mint={candidate.tokenAddress} src={candidate.tokenImage} symbol={candidate.tokenSymbol}/> {candidate.tokenSymbol}
                      </span>
                      <span className="mt-0.5 block truncate font-mono text-[10px] text-[#8290a4]">
                        {candidate.tokenAddress}
                      </span>
                    </a>
                    <div className="shrink-0 text-right">
                      <div className="text-xs font-semibold text-terminal-accent">
                        {candidate.accumulationScore}/100 · {candidate.stage === 'incomplete' ? 'partial' : 'heuristic'}
                      </div>
                      <div className="mt-0.5 text-[10px] text-[#8290a4]">
                        {formatUsd(candidate.metrics.reserveInUsd)} liquidity
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="p-8 text-center text-sm text-[#8e9db1]">
                No candidates are available in the current provider sample.
              </p>
            )}
            <footer className="flex flex-wrap justify-between gap-2 border-t border-terminal-line px-4 py-2.5 text-[10px] text-[#8290a4]">
              <span>
                {data.meta.dataSource} · {new Date(data.meta.observedAt).toLocaleString()} {Date.now() >= data.meta.cacheExpiresAt && '· Stale'}
              </span>
              <span>Market &amp; Onchain Data powered by CoinGecko API</span>
            </footer>
          </>
        )}
      </section>
    </main>
  );
}
