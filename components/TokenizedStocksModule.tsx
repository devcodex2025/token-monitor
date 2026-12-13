'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type { StockOverview, TokenizedStock } from '@/types/tokenizedStocks';

const GUEST_WATCHLIST_ID =
  'tm_stock_guest_' + (typeof window === 'undefined' ? 'browser' : 'browser');

function formatUsd(value: number | null, digits = 2): string {
  if (value === null || !Number.isFinite(value)) return 'N/A';
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(2)}K`;
  return `$${value.toFixed(digits)}`;
}

function formatPct(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return 'N/A';
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
}

function shortenAddress(address: string): string {
  return `${address.slice(0, 5)}…${address.slice(-5)}`;
}

export default function TokenizedStocksModule() {
  const [overview, setOverview] = useState<StockOverview & {
    checkedAt?: number;
    sourceStatus?: string;
    coverageLimitations?: string[];
  } | null>(null);
  const [assets, setAssets] = useState<TokenizedStock[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState('market_cap');
  const [watching, setWatching] = useState<Set<string>>(new Set());

  useEffect(() => {
    setLoading(true);
    setError(null);
    Promise.all([
      fetch('/api/stocks/overview?refresh=false', {
        cache: 'no-store',
      }),
      fetch(
        `/api/stocks?q=${encodeURIComponent(search)}&category=${encodeURIComponent(category)}&sort=${sort}&limit=100`,
        { cache: 'no-store' }
      ),
      fetch('/api/stocks/watchlist', {
        headers: { 'x-guest-watchlist-id': GUEST_WATCHLIST_ID },
        cache: 'no-store',
      }),
    ])
      .then(async ([overviewResponse, stocksResponse, watchlistResponse]) => {
        const overviewPayload = await overviewResponse.json();
        const stocksPayload = await stocksResponse.json();
        const watchlistPayload = await watchlistResponse.json();
        if (!overviewResponse.ok) {
          throw new Error(overviewPayload.error || 'Unable to load stock overview');
        }
        if (!stocksResponse.ok) {
          throw new Error(stocksPayload.error || 'Unable to load stock table');
        }
        setOverview(overviewPayload);
        setAssets(stocksPayload.data || []);
        setWatching(
          new Set(
            (watchlistPayload.items || []).map(
              (item: { mintAddress: string }) => item.mintAddress
            )
          )
        );
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to load tokenized stocks');
      })
      .finally(() => setLoading(false));
  }, [search, category, sort]);

  const filteredCount = useMemo(() => assets.length, [assets]);
  const topAssets = useMemo(
    () =>
      assets
        .filter((asset) => asset.marketCapUsd !== null)
        .sort((a, b) => (b.marketCapUsd || 0) - (a.marketCapUsd || 0))
        .slice(0, 10),
    [assets]
  );

  const toggleWatchlist = async (asset: TokenizedStock) => {
    const isWatching = watching.has(asset.mintAddress);
    try {
      const response = await fetch('/api/stocks/watchlist', {
        method: isWatching ? 'DELETE' : 'POST',
        headers: {
          'content-type': 'application/json',
          'x-guest-watchlist-id': GUEST_WATCHLIST_ID,
        },
        body: JSON.stringify({ mintAddress: asset.mintAddress, name: asset.companyName }),
      });
      if (!response.ok) {
        const payload = await response.json();
        throw new Error(payload.error || 'Unable to update watchlist');
      }
      setWatching((current) => {
        const next = new Set(current);
        if (isWatching) next.delete(asset.mintAddress);
        else next.add(asset.mintAddress);
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update watchlist');
    }
  };

  return (
    <main className="min-h-screen p-4 md:p-6">
      <div className="mx-auto max-w-[1500px] space-y-5">
        <header className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.16em] text-terminal-accent">
              Tokenized Stocks
            </p>
            <h1 className="mt-1 text-2xl font-bold text-white">Tokenized stocks and ETFs on Solana</h1>
            <p className="mt-2 max-w-3xl text-sm text-[#8e9db1]">
              Check each token’s issuer and Solana mint before comparing <a href="/stocks/compare" className="text-terminal-link">stock tokens</a>.
              Prices and volume describe onchain markets.
              Ownership of a token does not grant direct shareholder rights.
            </p>
          </div>
          <div className="flex gap-2">
            <Link href="/stocks/new" className="rounded-md border border-terminal-line px-3 py-2 text-xs text-terminal-secondary hover:text-white">
              New Listings
            </Link>
            <Link href="/stocks/analytics" className="rounded-md border border-terminal-line px-3 py-2 text-xs text-terminal-secondary hover:text-white">
              Analytics
            </Link>
          </div>
        </header>

        {error && (
          <div role="alert" className="rounded-md border border-[#713842] bg-[#24151a] px-4 py-3 text-sm text-[#f4a6a6]">
            {error}
          </div>
        )}

        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ['Verified Stocks', overview ? overview.totals.verifiedStocks : 'N/A'],
            ['Tokenized ETFs', overview ? overview.totals.verifiedEtfs : 'N/A'],
            ['Verified issuers', overview ? overview.totals.activeIssuers : 'N/A'],
            ['24H Volume', `${formatUsd(overview?.totals.volume24hUsd ?? null)}${overview && !overview.coverage.volumeComplete ? ' (partial)' : ''}`],
            ['Market Cap', `${formatUsd(overview?.totals.marketCapUsd ?? null)}${overview && !overview.coverage.marketCapComplete ? ' (partial)' : ''}`],
            ['DEX Liquidity', `${formatUsd(overview?.totals.dexLiquidityUsd ?? null)}${overview && !overview.coverage.liquidityComplete ? ' (partial)' : ''}`],
            ['New 24H', overview?.totals.new24h ?? 'N/A'],
            ['New 7D', overview?.totals.new7d ?? 'N/A'],
          ].map(([label, value]) => (
            <div key={String(label)} className="rounded-lg border border-terminal-border bg-terminal-panel p-4">
              <div className="text-[10px] uppercase tracking-wide text-terminal-muted">{label}</div>
              <div className="mt-2 text-lg font-semibold text-white">{value}</div>
            </div>
          ))}
        </section>

        <section className="overflow-hidden rounded-lg border border-terminal-border bg-terminal-panel">
          <div className="flex items-center justify-between border-b border-terminal-border px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold text-white">Top 10 by Market Capitalization</h2>
              <p className="mt-1 text-[11px] text-terminal-muted">Verified Solana tokenized assets with source-reported market data</p>
            </div>
            <Link href="/stocks/analytics" className="text-xs text-terminal-link hover:text-[#91c3ff]">
              Full analytics
            </Link>
          </div>
          {loading ? (
            <div className="p-8 text-center text-xs text-terminal-muted">Loading market rankings…</div>
          ) : topAssets.length === 0 ? (
            <div className="p-8 text-center text-xs text-terminal-muted">No complete market-cap rankings are currently available.</div>
          ) : (
            <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-5">
              {topAssets.map((asset, index) => (
                <Link
                  key={asset.mintAddress}
                  href={`/stocks/${asset.mintAddress}`}
                  className="group rounded-lg border border-terminal-border bg-[#0b1320] p-3 transition hover:border-terminal-outline hover:bg-[#111e30]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full border border-[#26364b] bg-terminal-panel text-[10px] font-bold text-terminal-link">
                      {index + 1}
                    </span>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={asset.logoUrl || ''}
                      alt=""
                      className="h-10 w-10 rounded-full border border-[#26364b] bg-terminal-panel object-cover"
                      onError={(event) => {
                        event.currentTarget.src =
                          `https://ui-avatars.com/api/?name=${encodeURIComponent(asset.companyName)}&background=101827&color=75baff&size=96`;
                      }}
                    />
                  </div>
                  <div className="mt-3 truncate text-sm font-semibold text-white group-hover:text-terminal-link">
                    {asset.companyName}
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono text-terminal-link">{asset.tokenTicker}</span>
                    <span className="font-mono text-white">{formatUsd(asset.marketCapUsd)}</span>
                  </div>
                  <div className="mt-2 text-[10px] text-terminal-muted">
                    Volume {formatUsd(asset.volume24hUsd)}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-lg border border-[#503f20] bg-[#18150e] p-4">
          <div className="text-sm font-semibold text-[#e1bf67]">Coverage notice</div>
          <p className="mt-1 text-xs leading-5 text-[#b2a98f]">
            Market figures are shown only when a current source response is available.
            A traditional-equity licensed reference feed is not configured, so premium,
            discount and holder analytics are unavailable rather than estimated.
          </p>
          {overview?.coverageLimitations?.length ? (
            <ul className="mt-2 list-disc pl-5 text-xs text-[#9c9278]">
              {overview.coverageLimitations.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ) : null}
        </section>

        <section className="overflow-hidden rounded-lg border border-terminal-border bg-terminal-panel">
          <div className="grid gap-3 border-b border-terminal-border p-3 md:grid-cols-[1fr_180px_180px]">
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search company, ticker, or mint..."
              className="h-10 rounded-md border border-terminal-line bg-terminal-side px-3 text-sm text-white"
            />
            <select
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              className="h-10 rounded-md border border-terminal-line bg-terminal-side px-3 text-sm text-white"
            >
              <option value="">All categories</option>
              <option value="Tokenized stock">Stocks</option>
              <option value="Tokenized ETF">ETFs</option>
              <option value="Synthetic equity exposure">Synthetic</option>
            </select>
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value)}
              className="h-10 rounded-md border border-terminal-line bg-terminal-side px-3 text-sm text-white"
            >
              <option value="market_cap">Market cap</option>
              <option value="volume">24H volume</option>
              <option value="liquidity">Liquidity</option>
              <option value="change24h">24H change</option>
              <option value="price">Token price</option>
            </select>
          </div>

          {loading ? (
            <div className="p-10 text-center text-sm text-terminal-muted">Loading verified registry…</div>
          ) : assets.length === 0 ? (
            <div className="p-10 text-center text-sm text-terminal-muted">
              No verified assets match this view.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1180px] text-left text-xs">
                <thead className="border-b border-terminal-border text-[10px] uppercase text-terminal-muted">
                  <tr>
                    <th className="p-3">Asset</th>
                    <th className="p-3">Underlying / token</th>
                    <th className="p-3">Issuer</th>
                    <th className="p-3 text-right">Token price</th>
                    <th className="p-3 text-right">Reference / premium</th>
                    <th className="p-3 text-right">24H</th>
                    <th className="p-3 text-right">Market cap</th>
                    <th className="p-3 text-right">Volume</th>
                    <th className="p-3 text-right">Liquidity</th>
                    <th className="p-3">Mint</th>
                    <th className="p-3"></th>
                  </tr>
                </thead>
                <tbody>
                  {assets.map((asset) => (
                    <tr key={asset.mintAddress} className="border-b border-terminal-border/60 hover:bg-[#111e30]">
                      <td className="p-3">
                        <Link href={`/stocks/${asset.mintAddress}`} className="flex items-center gap-2 text-white hover:text-terminal-link">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={asset.logoUrl || ''}
                            alt=""
                            className="h-8 w-8 rounded-full border border-[#26364b] bg-terminal-side object-cover"
                            onError={(event) => {
                              event.currentTarget.src =
                                `https://ui-avatars.com/api/?name=${encodeURIComponent(asset.companyName)}&background=101827&color=75baff&size=96`;
                            }}
                          />
                          <span>
                            <span className="block font-semibold">{asset.companyName}</span>
                            <span className="mt-0.5 block text-[10px] text-terminal-muted">{asset.category}</span>
                          </span>
                        </Link>
                      </td>
                      <td className="p-3">
                        <div className="font-mono text-terminal-secondary">{asset.underlyingTicker}</div>
                        <div className="mt-1 text-terminal-accent">{asset.tokenTicker}</div>
                      </td>
                      <td className="p-3 text-terminal-secondary">{asset.issuer.name}</td>
                      <td className="p-3 text-right font-mono text-white">{formatUsd(asset.tokenPriceUsd)}</td>
                      <td className="p-3 text-right text-terminal-muted">N/A</td>
                      <td className={`p-3 text-right font-mono ${(asset.change24hPct || 0) >= 0 ? 'text-[#63d7a0]' : 'text-[#f28f8f]'}`}>
                        {formatPct(asset.change24hPct)}
                      </td>
                      <td className="p-3 text-right text-terminal-secondary">{formatUsd(asset.marketCapUsd)}</td>
                      <td className="p-3 text-right text-terminal-secondary">{formatUsd(asset.volume24hUsd)}</td>
                      <td className="p-3 text-right text-terminal-secondary">{formatUsd(asset.liquidityUsd)}</td>
                      <td className="p-3">
                        <a href={asset.solscanUrl} target="_blank" rel="noreferrer" className="font-mono text-terminal-link">
                          {shortenAddress(asset.mintAddress)}
                        </a>
                      </td>
                      <td className="p-3 text-right">
                        <button
                          type="button"
                          onClick={() => toggleWatchlist(asset)}
                          className={`rounded border px-2 py-1 ${
                            watching.has(asset.mintAddress)
                              ? 'border-[#318b68] text-[#63d7a0]'
                              : 'border-[#2b3a4e] text-[#91a0b3] hover:text-white'
                          }`}
                        >
                          {watching.has(asset.mintAddress) ? 'Watching' : 'Watch'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="border-t border-terminal-border px-4 py-3 text-xs text-terminal-muted">
            Showing {filteredCount} verified token
          </div>
        </section>
      </div>
    </main>
  );
}
