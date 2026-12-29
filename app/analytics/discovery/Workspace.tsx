'use client';

import DiscoveryBuilder from '@/components/DiscoveryBuilder';
import AssetLogo from '@/components/AssetLogo';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import type { AccumulationRadarResponse, AccumulationSignalItem } from '@/types/coingecko';
import DashboardShell from '@/components/DashboardShell';
import { OrbLoader, PreloaderPanel } from '@/components/Preloader';

type DiscoveryPayload = AccumulationRadarResponse;
type AgeFilter = 'all' | '24h' | '72h';

function formatUsd(value: number) {
  if (!Number.isFinite(value)) return 'N/A';
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  return `$${value.toFixed(0)}`;
}

export default function DiscoveryPage() {
  const [data, setData] = useState<DiscoveryPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [age, setAge] = useState<AgeFilter>('all');
  const [strictOnly, setStrictOnly] = useState(false);
  const [search, setSearch] = useState('');

  const load = async (refresh = false) => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/analytics/discovery${refresh ? '?refresh=1' : ''}`);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Failed to load discovery');
      setData(payload);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to load discovery');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const query = new URLSearchParams(window.location.search).get('q');
    if (query) setSearch(query);
    load(false);
  }, []);

  const items = useMemo(() => {
    if (!data) return [];
    const now = Date.now();
    const seen = new Set<string>();
    return data.candidates.filter((item) => {
      if (strictOnly && !item.passedAllCriteria) return false;
      if (search.trim()) {
        const needle = search.trim().toLowerCase();
        const matches =
          item.tokenAddress.toLowerCase().includes(needle) ||
          item.tokenSymbol.toLowerCase().includes(needle) ||
          item.tokenName.toLowerCase().includes(needle);
        if (!matches) return false;
      }
      if (age !== 'all') {
        if (!item.poolCreatedAt) return false;
        const ageMs = now - new Date(item.poolCreatedAt).getTime();
        if (age === '24h' && ageMs > 24 * 60 * 60 * 1000) return false;
        if (age === '72h' && ageMs > 72 * 60 * 60 * 1000) return false;
      }
      if (seen.has(item.tokenAddress)) return false;
      seen.add(item.tokenAddress);
      return true;
    });
  }, [data, age, strictOnly, search]);

  return (
    <DashboardShell title="Token Discovery">
      <main className="min-h-screen p-4 md:p-6">
      <div className="mx-auto max-w-[1500px] space-y-5">
        <header className="terminal-panel p-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-xs uppercase tracking-wider text-terminal-success">
                Analytics / Discovery
              </p>
              <h1 className="mt-1 text-2xl font-bold text-white">New and trending Solana pools</h1>
              <p className="mt-2 text-sm text-terminal-muted">
                Search by name or mint and filter by pool age. Each token appears once, even if it trades in multiple pools.
                Pool age refers to the observed pair and may differ from the age of the token.{' '}
                <a className="text-terminal-link" href="/guides/pool-liquidity">How to read pool liquidity →</a>
              </p>
            </div>
            <div className="flex gap-2">
              <Link href="/analytics" className="terminal-button-secondary text-xs">
                Analytics
              </Link>
              <button
                type="button"
                onClick={() => load(true)}
                disabled={loading}
                className="terminal-button-primary text-xs inline-flex items-center gap-2"
              >
                {loading ? <OrbLoader state="searching" size={20} label="Scanning..." className="!text-inherit" /> : 'Refresh'}
              </button>
            </div>
          </div>
        </header>
        <DiscoveryBuilder />

        <section className="terminal-panel p-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
            <label className="md:col-span-6">
              <span className="mb-1 block text-[11px] uppercase tracking-wider text-terminal-muted">
                Mint / name / symbol
              </span>
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search discovery candidates..."
                className="terminal-input w-full text-sm"
              />
            </label>
            <label className="md:col-span-3">
              <span className="mb-1 block text-[11px] uppercase tracking-wider text-terminal-muted">
                Pool age
              </span>
              <select
                value={age}
                onChange={(event) => setAge(event.target.value as AgeFilter)}
                className="terminal-input w-full text-sm"
              >
                <option value="all">Any observed age</option>
                <option value="24h">Last 24h</option>
                <option value="72h">Last 72h</option>
              </select>
            </label>
            <label className="flex items-end md:col-span-3">
              <span className="flex min-h-10 items-center gap-2 rounded border border-terminal-border bg-terminal-bg px-3 text-sm text-terminal-text">
                <input
                  type="checkbox"
                  checked={strictOnly}
                  onChange={(event) => setStrictOnly(event.target.checked)}
                />
                Strict accumulation only
              </span>
            </label>
          </div>
        </section>

        {error && (
          <div className="rounded-lg border border-terminal-danger/40 bg-terminal-danger/10 p-4 text-sm text-terminal-danger">
            {error}
          </div>
        )}

        {loading && !data && (
          <PreloaderPanel
            state="searching"
            title="Scanning recent Solana pools"
            subtitle="Filtering new & trending pairs in the $15K–$500K liquidity corridor..."
            variant="table"
            beam={false}
            rows={6}
          />
        )}

        {!loading && data && items.length === 0 && (
          <div className="terminal-panel py-16 text-center text-sm text-terminal-muted">
            No discovery candidates match these filters.
          </div>
        )}

        {items.length > 0 && (
          <div className="terminal-panel overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead className="border-b border-terminal-border text-[11px] uppercase tracking-wider text-terminal-muted">
                <tr>
                  <th className="p-3">Token</th>
                  <th className="p-3">Launchpad</th>
                  <th className="p-3">Observed pool age</th>
                  <th className="p-3">Liquidity</th>
                  <th className="p-3">24h volume</th>
                  <th className="p-3">Signal</th>
                  <th className="p-3">Pool</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item: AccumulationSignalItem) => (
                  <tr
                    key={item.tokenAddress}
                    className="border-b border-terminal-border/50 hover:bg-terminal-bg/50"
                  >
                    <td className="p-3">
                      <Link
                        href={`/tokens/${item.tokenAddress}`}
                        className="font-semibold text-white hover:text-terminal-success"
                      >
                        <AssetLogo mint={item.tokenAddress} src={item.tokenImage} symbol={item.tokenSymbol}/> {item.tokenSymbol}
                      </Link>
                      <div className="mt-1 max-w-[180px] truncate font-mono text-[11px] text-terminal-muted">
                        {item.tokenAddress}
                      </div>
                    </td>
                    <td className="p-3 text-terminal-muted">Unknown</td>
                    <td className="p-3 text-terminal-muted">
                      {item.poolCreatedAt
                        ? new Date(item.poolCreatedAt).toLocaleString()
                        : 'Unknown'}
                    </td>
                    <td className="p-3 font-mono text-terminal-text">
                      {formatUsd(item.metrics.reserveInUsd)}
                    </td>
                    <td className="p-3 font-mono text-terminal-text">
                      {item.metrics.availability.volume24h ? formatUsd(item.metrics.volume24hUsd) : 'N/A'}
                    </td>
                    <td className="p-3">
                      <span
                        className={
                          item.passedAllCriteria
                            ? 'rounded border border-terminal-success/40 bg-terminal-success/10 px-2 py-1 text-xs text-terminal-success'
                            : 'rounded border border-terminal-border px-2 py-1 text-xs text-terminal-muted'
                        }
                      >
                        {item.accumulationScore}/100 · {item.stage === 'expanded' ? 'Watch Closely · 3/4' : item.tier} {Object.values(item.metrics.availability).every(Boolean) ? '(heuristic)' : '(partial)'}
                      </span>
                    </td>
                    <td className="p-3">
                      <a
                        href={item.geckoTerminalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-terminal-success"
                      >
                        {item.dexName} ↗
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {data?.meta && (
          <footer className="flex flex-wrap justify-between gap-2 text-xs text-terminal-muted">
            <span>
              Source: {data.meta.dataSource} · Oldest input{' '}
              {new Date(data.meta.observedAt).toLocaleString()} {Date.now() >= data.meta.cacheExpiresAt && '· Stale'}
            </span>
            <span>
              Scanned {data.meta.scannedPools}; corridor {data.meta.corridorPools};{' '}
              evaluated {data.meta.evaluatedPools}
            </span>
            <span>Market &amp; Onchain Data powered by CoinGecko API</span>
          </footer>
        )}
      </div>
      </main>
    </DashboardShell>
  );
}
