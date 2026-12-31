'use client';

import AssetLogo from '@/components/AssetLogo';
import AssetSwapCard from '@/components/AssetSwapCard';
import MarketChart from '@/components/MarketChart';
import { PreloaderPanel } from '@/components/Preloader';
import { formatUsd } from '@/lib/tokenDisplay';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { calculatePriceDivergencePct } from '@/lib/crossDex';

interface PoolMetric {
  poolAddress: string;
  poolName: string;
  dexName: string;
  reserveInUsd: number;
  volume24hUsd: number;
  priceUsd: number;
  buys24h: number;
  sells24h: number;
  priceChange24hPct: number;
  geckoTerminalUrl: string;
  availability: { reserve: boolean; volume24h: boolean; price: boolean; priceChange24h: boolean; flow24h: boolean };
}

interface TokenMetric {
  mint: string;
  name: string;
  symbol: string;
  imageUrl: string | null;
  priceUsd: number;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  totalReserveInUsd: number;
  volume24hUsd: number;
  pools: PoolMetric[];
  availability: { price: boolean; positionValue: boolean; reserve: boolean; volume24h: boolean; flow24h: boolean };
  migration: {
    hasNewPoolAlert: boolean;
    hasLiquidityMigration: boolean;
  };
  netFlow24h: {
    buys: number;
    sells: number;
    sentiment: string;
  };
}

interface IntelligencePayload {
  mint: string;
  token: TokenMetric | null;
  pools: unknown[];
  ohlcv: [number, number, number, number, number, number][];
  ohlcvCoverage: { status: string; expected: number; received: number };
  selectedPeriod: OhlcvPeriod;
  periods: Record<string, string>;
  meta: {
    source: string;
    generatedAt: number;
    ohlcvFetchedAt: number | null;
    tokenFetchedAt: number | null;
    poolFetchedAt: number | null;
    simplePriceFetchedAt: number | null;
    stale: boolean;
    coverage: string;
  };
}

type OhlcvPeriod = '12h' | '7d' | '30d';

const OHLCV_PERIODS: Array<{ value: OhlcvPeriod; label: string }> = [
  { value: '12h', label: '12h' },
  { value: '7d', label: '7d' },
  { value: '30d', label: '30d' },
];

function formatDivergence(priceUsd: number, referencePriceUsd: number) {
  const divergencePct = calculatePriceDivergencePct(priceUsd, referencePriceUsd);
  return divergencePct === null ? 'N/A' : `${divergencePct.toFixed(2)}%`;
}

export default function TokenDetailPage({
  params,
}: {
  params: { mint: string };
}) {
  const mint = params.mint;
  const [data, setData] = useState<IntelligencePayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState<OhlcvPeriod>('12h');
  const [coverage, setCoverage] = useState<{ complete: boolean; samples: number; firstObservedAt: number | null; lastObservedAt: number | null; largestGapMs: number; sources: string[] } | null>(null);
  const [observationSummary, setObservationSummary] = useState<{ first: { priceUsd: number }; last: { priceUsd: number }; sampledLowUsd: number; sampledHighUsd: number; priceChangePct: number } | null>(null);
  const [coverageError, setCoverageError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch(
          `/api/cg/token-intelligence/${encodeURIComponent(mint)}?period=${period}`
        );
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || 'Failed to load token');
        if (active) setData(payload);
      } catch (cause) {
        if (active) {
          setError(cause instanceof Error ? cause.message : 'Failed to load token');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [mint, period]);

  useEffect(() => {
    if (!data) return;
    const controller = new AbortController();
    setCoverage(null); setObservationSummary(null); setCoverageError(null);
    fetch(`/api/v1/tokens/${encodeURIComponent(mint)}/coverage`, { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => { const payload = await response.json(); if (!response.ok) throw new Error(payload.error || 'Coverage unavailable'); setCoverage(payload.coverage); setObservationSummary(payload.summary); })
      .catch((cause) => { if (!controller.signal.aborted) setCoverageError(cause instanceof Error ? cause.message : 'Coverage unavailable'); });
    return () => controller.abort();
  }, [data, mint]);

  const history = useMemo<[number, number][]>(() => {
    if (!data?.ohlcv.length) return [];
    const candles = data.ohlcv
      .map((candle) => ({
        time: Number(candle[0]) * 1000,
        close: Number(candle[4]),
      }))
      .filter((candle) => Number.isFinite(candle.time) && Number.isFinite(candle.close) && candle.close > 0)
      .sort((a, b) => a.time - b.time);
    return candles.map((c) => [c.time, c.close]);
  }, [data]);

  const token = data?.token;
  const referencePool = token?.pools.find((pool) => pool.priceUsd > 0) || null;

  return (
    <DashboardShell title="Token Intelligence">
      <main className="min-h-screen p-4 md:p-6">
      <div className="mx-auto max-w-[1500px] space-y-5">
        <header className="terminal-panel p-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-xs uppercase tracking-wider text-terminal-success">
                Token Intelligence
              </p>
              <h1 className="mt-1 text-2xl font-bold text-white">
                {token && <AssetLogo mint={token.mint} src={token.imageUrl} symbol={token.symbol} size={38}/>} {token ? `${token.symbol} · ${token.name}` : 'Solana Token'}
              </h1>
              <p className="mt-1 max-w-2xl break-all font-mono text-xs text-terminal-muted">
                {mint}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {token && (
                <a href="#buy-swap" className="terminal-button-primary text-xs">
                  Buy / Swap
                </a>
              )}
              <Link href="/analytics/discovery" className="terminal-button-secondary text-xs">
                Discovery
              </Link>
              <Link
                href={`/share/token/${encodeURIComponent(mint)}`}
                className="terminal-button-secondary text-xs"
              >
                Share Research
              </Link>
              <Link
                href={`/embed/token/${encodeURIComponent(mint)}`}
                className="terminal-button-secondary text-xs"
              >
                Embed
              </Link>
              <Link href="/monitor" className="terminal-button-primary text-xs">
                Monitor Live
              </Link>
            </div>
          </div>
        </header>

        {error && (
          <div className="rounded-lg border border-terminal-danger/40 bg-terminal-danger/10 p-4 text-sm text-terminal-danger">
            {error}
          </div>
        )}

        {loading && (
          <PreloaderPanel
            state="searching"
            title="Loading verified token & pool metrics"
            subtitle="Inspecting primary DEX pools, 24h net buyer flow, and OHLCV candles..."
            variant="chart"
          />
        )}

        {!loading && token && (
          <>
            <section className="grid grid-cols-2 gap-3 md:grid-cols-5">
              {[
                ['Price USD', token.availability.price ? formatUsd(token.priceUsd) : 'N/A'],
                ['Market Cap', formatUsd(token.marketCapUsd)],
                ['FDV', formatUsd(token.fdvUsd)],
                ['Liquidity', token.availability.reserve ? formatUsd(token.totalReserveInUsd) : 'N/A'],
                ['24h Volume', token.availability.volume24h ? formatUsd(token.volume24hUsd) : 'N/A'],
              ].map(([label, value]) => (
                <div key={String(label)} className="terminal-panel p-4">
                  <div className="text-[11px] uppercase tracking-wider text-terminal-muted">
                    {label}
                  </div>
                  <div className="mt-1 font-mono text-base font-bold text-white">
                    {value}
                  </div>
                </div>
              ))}
            </section>

            <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="terminal-panel p-4 lg:col-span-2">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="font-bold text-white">{period} OHLCV</h2>
                    <span className="text-xs text-terminal-muted">
                      Primary pool · {data.ohlcvCoverage.status} · {data.ohlcvCoverage.received}/{data.ohlcvCoverage.expected} candles
                      {data.meta.ohlcvFetchedAt && <> · Fetched {new Date(data.meta.ohlcvFetchedAt).toLocaleString()}</>}
                    </span>
                  </div>
                  <div className="flex gap-1" aria-label="OHLCV period">
                    {OHLCV_PERIODS.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={period === option.value}
                        onClick={() => setPeriod(option.value)}
                        className={`rounded border px-3 py-1.5 text-xs ${
                          period === option.value
                            ? 'border-terminal-success/50 bg-terminal-success/10 text-terminal-success'
                            : 'border-terminal-border text-terminal-muted hover:text-white'
                        }`}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>
                {history.length >= 2 ? (
                  <MarketChart
                    key={mint}
                    symbol={token.symbol}
                    history={history}
                    price={token.priceUsd}
                    change={token.pools.find((pool) => pool.availability.priceChange24h && Number.isFinite(pool.priceChange24hPct))?.priceChange24hPct ?? null}
                  />
                ) : (
                  <div className="mt-4 rounded border border-terminal-border p-8 text-center text-sm text-terminal-muted">
                    At least two candles are required to chart this period.
                  </div>
                )}
              </div>

              <div className="space-y-4">
                <AssetSwapCard mint={token.mint} symbol={token.symbol} name={token.name} assetType="token" />
                <div className="terminal-panel p-4">
                  <h2 className="font-bold text-white">Flow &amp; Events</h2>
                  <dl className="mt-4 space-y-3 text-sm">
                    <div className="flex justify-between gap-3">
                      <dt className="text-terminal-muted">24h buys</dt>
                      <dd className="font-mono text-terminal-success">
                        {token.availability.flow24h ? token.netFlow24h.buys : 'N/A'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-terminal-muted">24h sells</dt>
                      <dd className="font-mono text-terminal-danger">
                        {token.availability.flow24h ? token.netFlow24h.sells : 'N/A'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-terminal-muted">Sentiment</dt>
                      <dd className="text-terminal-text">{token.availability.flow24h ? token.netFlow24h.sentiment : 'N/A'}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-terminal-muted">New pool alert</dt>
                      <dd>{token.migration.hasNewPoolAlert ? 'Yes' : 'No'}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-terminal-muted">Migration</dt>
                      <dd>{token.migration.hasLiquidityMigration ? 'Detected' : 'Not detected'}</dd>
                    </div>
                  </dl>
                </div>
              </div>
            </section>

            <section className="terminal-panel p-4">
              <h2 className="font-bold text-white">Collected price observations</h2>
              {coverageError ? <p role="alert" className="mt-2 text-sm text-terminal-warning">{coverageError}</p> : coverage ? <p className="mt-2 text-sm text-terminal-muted">
                {coverage.complete ? 'Coverage meets the two-hour maximum-gap check' : 'Insufficient coverage for historical signals'} · {coverage.samples} price observations in the last 24 hours · largest gap {(coverage.largestGapMs / 3_600_000).toFixed(1)} hours.
                {coverage.lastObservedAt ? ` Last observation ${new Date(coverage.lastObservedAt).toLocaleString()} from ${coverage.sources.join(', ')}.` : ' No price observations recorded.'} Observations are collected only when the application requests token data and do not constitute continuous trade history.
              </p> : <p className="mt-2 text-sm text-terminal-muted">Checking observation coverage…</p>}
              {observationSummary && <p className="mt-2 text-sm text-terminal-text">Observed first to last: {formatUsd(observationSummary.first.priceUsd)} → {formatUsd(observationSummary.last.priceUsd)} ({observationSummary.priceChangePct.toFixed(2)}%). Sampled range: {formatUsd(observationSummary.sampledLowUsd)}–{formatUsd(observationSummary.sampledHighUsd)}. These are observed samples, not the period’s true high and low.</p>}
            </section>
            <section className="terminal-panel overflow-x-auto">
              <h2 className="p-4 font-bold text-white">Cross-pool liquidity</h2>
              <p className="px-4 pb-3 text-xs text-terminal-muted">
                USD price divergence is normalized against the highest-liquidity pool.
              </p>
              {token.pools.length > 0 ? (
                <table className="w-full min-w-[1000px] text-left text-sm">
                  <thead className="border-y border-terminal-border text-[11px] uppercase tracking-wider text-terminal-muted">
                    <tr>
                      <th className="p-3">DEX / Pool</th>
                      <th className="p-3">Reserve</th>
                      <th className="p-3">24h Volume</th>
                      <th className="p-3">USD Price</th>
                      <th className="p-3">Divergence vs Primary</th>
                      <th className="p-3">24h Change</th>
                      <th className="p-3">Buys / Sells</th>
                    </tr>
                  </thead>
                  <tbody>
                    {token.pools.map((pool) => (
                      <tr key={pool.poolAddress} className="border-b border-terminal-border/50">
                        <td className="p-3">
                          <a
                            href={pool.geckoTerminalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold text-terminal-success"
                          >
                            {pool.dexName} ↗
                          </a>
                          <div className="mt-1 max-w-[220px] truncate font-mono text-[11px] text-terminal-muted">
                            {pool.poolName}
                          </div>
                        </td>
                        <td className="p-3 font-mono">{pool.availability.reserve ? formatUsd(pool.reserveInUsd) : 'N/A'}</td>
                        <td className="p-3 font-mono">{pool.availability.volume24h ? formatUsd(pool.volume24hUsd) : 'N/A'}</td>
                        <td className="p-3 font-mono">
                          {pool.priceUsd > 0 ? formatUsd(pool.priceUsd) : 'N/A'}
                        </td>
                        <td className="p-3 font-mono">
                          {referencePool && pool.priceUsd > 0
                            ? formatDivergence(pool.priceUsd, referencePool.priceUsd)
                            : 'N/A'}
                        </td>
                        <td className="p-3 font-mono">
                          {pool.availability.priceChange24h
                            ? `${pool.priceChange24hPct.toFixed(2)}%`
                            : 'N/A'}
                        </td>
                        <td className="p-3 font-mono">
                          {pool.availability.flow24h ? `${pool.buys24h} / ${pool.sells24h}` : 'N/A'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="p-8 text-center text-sm text-terminal-muted">
                  No indexed DEX pools were returned for this mint.
                </div>
              )}
            </section>
          </>
        )}

        {data?.meta && (
          <footer className="flex flex-wrap justify-between gap-2 text-xs text-terminal-muted">
            <span>
              Source: {data.meta.source} · assembled {new Date(data.meta.generatedAt).toLocaleString()} · token data {data.meta.tokenFetchedAt ? new Date(data.meta.tokenFetchedAt).toLocaleString() : 'fetch time unavailable'} · pools {data.meta.poolFetchedAt ? new Date(data.meta.poolFetchedAt).toLocaleString() : 'unavailable'}
            </span>
            <span>Coverage: {data.meta.coverage}</span>
            <span>Market &amp; Onchain Data powered by CoinGecko API</span>
          </footer>
        )}
      </div>
      </main>
    </DashboardShell>
  );
}
