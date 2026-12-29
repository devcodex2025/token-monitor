'use client';

import AssetLogo from '@/components/AssetLogo';
import { formatUsd, snapshotTimes, type SnapshotTimes } from '@/lib/tokenDisplay';
import { FormEvent, useEffect, useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { OrbLoader, PreloaderPanel } from '@/components/Preloader';

interface TokenComparisonData {
  mint: string;
  token: {
    name: string;
    symbol: string;
    imageUrl?: string | null;
    availability: { price: boolean; reserve: boolean; volume24h: boolean; flow24h: boolean };
    priceUsd: number;

    marketCapUsd: number | null;
    fdvUsd: number | null;
    totalReserveInUsd: number;
    volume24hUsd: number;
    netFlow24h: {
      buys: number;
      sells: number;
      sentiment: string;
    };
  } | null;
  meta: SnapshotTimes & {
    source: string;
    generatedAt: number;
    coverage: string;
  };
}

interface ComparisonResult {
  mint: string;
  data: TokenComparisonData | null;
  error: string | null;
}

const MAX_COMPARISON_TOKENS = 4;
const SOLANA_ADDRESS_PATTERN = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

async function fetchComparison(mint: string): Promise<ComparisonResult> {
  try {
    const response = await fetch(
      `/api/cg/token-intelligence/${encodeURIComponent(mint)}`
    );
    const payload = await response.json();
    if (!response.ok) {
      throw new Error(payload.error || `Failed to load ${mint}`);
    }
    return { mint, data: payload as TokenComparisonData, error: null };
  } catch (cause) {
    return {
      mint,
      data: null,
      error: cause instanceof Error ? cause.message : 'Failed to load token data',
    };
  }
}

const metrics: Array<{
  label: string;
  value: (token: NonNullable<TokenComparisonData['token']>) => string;
}> = [
  { label: 'Price (USD)', value: (token) => formatUsd(token.priceUsd, token.availability.price) },
  { label: 'Market cap', value: (token) => formatUsd(token.marketCapUsd) },
  { label: 'FDV', value: (token) => formatUsd(token.fdvUsd) },
  { label: 'Total liquidity', value: (token) => formatUsd(token.totalReserveInUsd, token.availability.reserve) },
  { label: '24h volume', value: (token) => formatUsd(token.volume24hUsd, token.availability.volume24h) },
  { label: '24h buys / sells', value: (token) => token.availability.flow24h ? `${token.netFlow24h.buys} / ${token.netFlow24h.sells}` : 'N/A' },
  { label: '24h flow sentiment', value: (token) => token.availability.flow24h ? token.netFlow24h.sentiment : 'N/A' },
];

export default function ComparePage() {
  const [mintInput, setMintInput] = useState('');
  const [results, setResults] = useState<ComparisonResult[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const mints = params.getAll('mint');
    if (mints.length < 2 || mints.length > MAX_COMPARISON_TOKENS) return;

    setMintInput(mints.join(', '));
    setLoading(true);
    void Promise.all(mints.map(fetchComparison)).then(setResults).finally(() => setLoading(false));
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const mints = mintInput.split(/[\s,]+/).filter(Boolean);

    if (mints.length < 2) {
      setError('Enter at least two Solana token mint addresses to compare.');
      return;
    }
    if (mints.length > MAX_COMPARISON_TOKENS) {
      setError(`Compare up to ${MAX_COMPARISON_TOKENS} tokens at a time.`);
      return;
    }
    if (mints.some((mint) => !SOLANA_ADDRESS_PATTERN.test(mint))) {
      setError('One or more entries are not valid Solana mint addresses.');
      return;
    }
    if (new Set(mints).size !== mints.length) {
      setError('Remove duplicate mint addresses before comparing.');
      return;
    }

    const params = new URLSearchParams();
    mints.forEach((mint) => params.append('mint', mint));
    window.history.replaceState(null, '', `/compare?${params.toString()}`);

    setLoading(true);
    setResults([]);
    const nextResults = await Promise.all(mints.map(fetchComparison));
    setResults(nextResults);
    setLoading(false);
  }

  const successfulResults = results.filter((result) => result.data?.token);

  return (
    <DashboardShell title="Compare Tokens">
      <main className="min-h-screen p-4 md:p-6">
        <div className="mx-auto max-w-[1500px] space-y-5">
          <header className="terminal-panel p-5">
            <p className="text-xs uppercase tracking-wider text-terminal-success">
              Research / Comparison
            </p>
            <h1 className="mt-1 text-2xl font-bold text-white">Compare Solana Tokens</h1>
            <p className="mt-2 text-sm text-terminal-muted">
              Compare live indexed market, liquidity, and 24-hour flow metrics. The URL updates
              with the selected mints so the comparison can be shared.{' '}
              <a className="text-terminal-link" href="/guides/pool-liquidity">Compare liquidity and volume →</a>
            </p>
          </header>

          <form onSubmit={handleSubmit} className="terminal-panel space-y-3 p-4">
            <label htmlFor="comparison-mints" className="block text-xs text-terminal-muted">
              Enter 2–{MAX_COMPARISON_TOKENS} mint addresses, separated by commas or spaces
            </label>
            <div className="flex flex-col gap-3 md:flex-row">
              <input
                id="comparison-mints"
                value={mintInput}
                onChange={(event) => setMintInput(event.target.value)}
                placeholder="Mint address 1, mint address 2"
                className="terminal-input min-h-10 flex-1 text-sm"
              />
              <button
                type="submit"
                disabled={loading}
                className="terminal-button-primary min-w-32 text-xs disabled:cursor-not-allowed disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
              >
                {loading ? <OrbLoader state="solving" size={20} label="Loading…" className="!text-inherit" /> : 'Compare'}
              </button>
            </div>
            {error && (
              <p role="alert" className="text-sm text-terminal-danger">
                {error}
              </p>
            )}
          </form>

          {loading && (
            <PreloaderPanel
              state="solving"
              title="Loading token metrics for comparison"
              subtitle="Fetching pool depth, 24h flow, and market metrics across selected mints..."
              variant="table"
              rows={4}
            />
          )}

          {!loading && results.length > 0 && (
            <section className="terminal-panel overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="border-b border-terminal-border text-[11px] uppercase tracking-wider text-terminal-muted">
                  <tr>
                    <th scope="col" className="p-3">Metric</th>
                    {results.map((result) => (
                      <th scope="col" key={result.mint} className="min-w-40 p-3">
                        {result.data?.token ? (
                          <>
                            <a
                              href={`/tokens/${result.mint}`}
                              className="font-semibold text-terminal-success hover:underline"
                            >
                              <AssetLogo mint={result.mint} src={result.data.token.imageUrl} symbol={result.data.token.symbol} size={24}/> {result.data.token.symbol || result.data.token.name || 'Token'}
                            </a>
                            <div className="mt-1 max-w-48 truncate font-mono text-[10px] font-normal text-terminal-muted">
                              {result.mint}
                            </div>
                          </>
                        ) : (
                          <span className="font-mono text-[10px] text-terminal-muted">
                            {result.mint}
                          </span>
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {metrics.map((metric) => (
                    <tr key={metric.label} className="border-b border-terminal-border/50">
                      <th scope="row" className="whitespace-nowrap p-3 text-terminal-muted">
                        {metric.label}
                      </th>
                      {results.map((result) => (
                        <td key={result.mint} className="p-3 font-mono text-terminal-text">
                          {result.data?.token
                            ? metric.value(result.data.token)
                            : result.error || 'Token data unavailable'}
                        </td>
                      ))}
                    </tr>
                  ))}
                  <tr className="border-b border-terminal-border/50">
                    <th scope="row" className="p-3 text-terminal-muted">Data source</th>
                    {results.map((result) => (
                      <td key={result.mint} className="p-3 text-xs text-terminal-text">
                        {result.data?.meta.source || 'Unavailable'}
                        {result.data && <div>{snapshotTimes(result.data.meta)}</div>}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row" className="p-3 text-terminal-muted">Coverage</th>
                    {results.map((result) => (
                      <td key={result.mint} className="p-3 text-xs text-terminal-muted">
                        {result.data?.meta.coverage || result.error || 'Unavailable'}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </section>
          )}

          {!loading && results.length > 0 && successfulResults.length === 0 && (
            <div role="alert" className="rounded-lg border border-terminal-danger/40 bg-terminal-danger/10 p-4 text-sm text-terminal-danger">
              No token metrics could be loaded. Check the mint addresses and provider availability.
            </div>
          )}

          <footer className="text-xs text-terminal-muted">
            Market &amp; Onchain Data powered by CoinGecko API. Metrics are provider-indexed
            snapshots, not investment advice.
          </footer>
        </div>
      </main>
    </DashboardShell>
  );
}
