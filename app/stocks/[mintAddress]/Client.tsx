'use client';

import MarketChart from '@/components/MarketChart';
import AssetSwapCard from '@/components/AssetSwapCard';
import { StockLogo } from '@/components/AssetLogo';
import { DexLogo } from '@/components/DexLogo';
import { PreloaderPanel } from '@/components/Preloader';

import { useEffect, useState } from 'react';
import { Fragment } from 'react';
import DashboardShell from '@/components/DashboardShell';
import type { TokenizedStock } from '@/types/tokenizedStocks';

interface MarketRow {
  dexName: string;
  dexLogo: string | null;
  poolAddress: string;
  pair: string;
  priceUsd: number | null;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  url: string;
}

function valueOrNa(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return 'N/A';
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(2)}K`;
  return `$${value.toFixed(2)}`;
}

export default function StockDetailPage({
  params,
}: {
  params: { mintAddress: string };
}) {
  const [history, setHistory] = useState<[number,number][]>([]);
  const [asset, setAsset] = useState<TokenizedStock | null>(null);
  const [markets, setMarkets] = useState<MarketRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [watching, setWatching] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch(`/api/stocks/${params.mintAddress}?history=true`, {
        cache: 'no-store',
        signal: controller.signal,
      }),
      fetch('/api/stocks/watchlist', {
        cache: 'no-store',
        headers: { 'x-guest-watchlist-id': 'tm_stock_guest_browser' },
        signal: controller.signal,
      }),
    ])
      .then(async ([assetResponse, watchlistResponse]) => {
        const payload = await assetResponse.json();
        const watchlistPayload = await watchlistResponse.json();
        if (!assetResponse.ok) throw new Error(payload.error || 'Unable to load asset');
        setHistory(payload.history ?? []);
        setAsset(payload.asset);
        setMarkets(payload.markets || []);
        setWatching(
          (watchlistPayload.items || []).some(
            (item: { mintAddress: string }) =>
              item.mintAddress === params.mintAddress
          )
        );
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Unable to load asset');
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [params.mintAddress]);

  const toggleWatchlist = async () => {
    if (!asset) return;
    const response = await fetch('/api/stocks/watchlist', {
      method: watching ? 'DELETE' : 'POST',
      headers: {
        'content-type': 'application/json',
        'x-guest-watchlist-id': 'tm_stock_guest_browser',
      },
      body: JSON.stringify({
        mintAddress: asset.mintAddress,
        name: asset.companyName,
      }),
    });
    if (response.ok) setWatching((current) => !current);
  };

  return (
    <DashboardShell title="Tokenized Stock">
      <main className="min-h-screen p-4 md:p-6">
        <div className="mx-auto max-w-[1500px] space-y-5">
          {loading ? (
            <PreloaderPanel
              state="searching"
              title="Loading verified tokenized asset"
              subtitle="Fetching Solana mint metrics, active DEX pools, and 30-day price history..."
              variant="chart"
            />
          ) : error ? (
            <div role="alert" className="rounded-lg border border-[#713842] bg-[#24151a] p-4 text-sm text-[#f4a6a6]">
              {error}
            </div>
          ) : asset ? (
            <>
              <header className="rounded-lg border border-terminal-border bg-terminal-panel p-5">
                <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                  <div className="flex items-center gap-4">
                    <StockLogo asset={asset} size={56}/>
                    <div>
                      <p className="text-xs text-terminal-accent">{asset.underlyingTicker} · {asset.tokenTicker}</p>
                      <h1 className="mt-1 text-2xl font-bold text-white">{asset.companyName}</h1>
                      <p className="mt-1 text-sm text-[#8e9db1]">{asset.issuer.name}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a href="#buy-swap" className="terminal-button-primary text-xs">
                      Buy / Swap
                    </a>
                    <button
                      type="button"
                      onClick={toggleWatchlist}
                      className={`rounded-md border px-3 py-2 text-xs ${
                        watching
                          ? 'border-[#318b68] text-[#63d7a0]'
                          : 'border-[#2b4f78] text-terminal-link'
                      }`}
                    >
                      {watching ? 'Remove from Watchlist' : 'Add to Watchlist'}
                    </button>
                  </div>
                </div>
              </header>

              <section className="grid gap-5 lg:grid-cols-3">
                <div className="min-w-0 lg:col-span-2">
                  <MarketChart key={asset.mintAddress} history={history} symbol={asset.tokenTicker}
                    price={asset.tokenPriceUsd} change={asset.change24hPct} stock />
                </div>
                <AssetSwapCard mint={asset.mintAddress} symbol={asset.tokenTicker} name={asset.companyName} assetType="stock" />
              </section>
              <section className="grid gap-5 lg:grid-cols-2">
                <div className="rounded-lg border border-terminal-border bg-terminal-panel p-5">
                  <h2 className="font-semibold">Market statistics</h2>
                  <dl className="mt-4 grid grid-cols-2 gap-y-4 text-sm">
                    {[
                      ['Market cap', valueOrNa(asset.marketCapUsd)],
                      ['24h volume', valueOrNa(asset.volume24hUsd)],
                      ['DEX liquidity', valueOrNa(asset.liquidityUsd)],
                    ].map(([label,value]) => <Fragment key={label}><dt className="text-terminal-muted">{label}</dt><dd>{value}</dd></Fragment>)}
                  </dl>
                  <a className="mt-6 inline-block text-sm text-terminal-link" href="/stocks/compare">Compare stock tokens →</a>
                </div>
                <div className="rounded-lg border border-terminal-border bg-terminal-panel p-5">
                  <h2 className="font-semibold text-white">Token Information</h2>
                  <dl className="mt-4 grid grid-cols-[140px_1fr] gap-y-3 text-xs">
                    {[
                      ['Blockchain', 'Solana'],
                      ['Mint', asset.mintAddress],
                      ['Category', asset.category],
                      ['Backing model', asset.backingModel],
                      ['Verification', asset.verificationStatus],
                      ['Listing date', asset.listingDate ? new Date(asset.listingDate).toLocaleString() : 'N/A'],
                      ['Redemption', 'See issuer documentation'],
                      ['Official docs', asset.officialDocumentationUrl || 'N/A'],
                    ].map(([label, value]) => (
                      <Fragment key={label}>
                        <dt className="text-terminal-muted">{label}</dt>
                        <dd className="break-all text-terminal-secondary">{value}</dd>
                      </Fragment>
                    ))}
                  </dl>
                </div>
              </section>

              <section className="overflow-hidden rounded-lg border border-terminal-border bg-terminal-panel">
                <div className="border-b border-terminal-border px-4 py-3">
                  <h2 className="font-semibold text-white">Trading Markets</h2>
                </div>
                {markets.length === 0 ? (
                  <div className="p-8 text-center text-sm text-terminal-muted">
                    No verified liquidity pools were returned by the current provider.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[900px] text-left text-xs">
                      <thead className="border-b border-terminal-border text-[10px] uppercase text-terminal-muted">
                        <tr>
                          <th className="p-3">DEX</th>
                          <th className="p-3">Pair</th>
                          <th className="p-3 text-right">Price</th>
                          <th className="p-3 text-right">Liquidity</th>
                          <th className="p-3 text-right">24H volume</th>
                          <th className="p-3">Pool</th>
                        </tr>
                      </thead>
                      <tbody>
                        {markets.map((market) => (
                          <tr key={market.poolAddress} className="border-b border-terminal-border/60">
                            <td className="p-3"><div className="flex items-center gap-2 text-terminal-secondary"><DexLogo dexName={market.dexName} dexLogo={market.dexLogo} size={18}/><span>{market.dexName}</span></div></td>
                            <td className="p-3 text-white">{market.pair}</td>
                            <td className="p-3 text-right">{valueOrNa(market.priceUsd)}</td>
                            <td className="p-3 text-right">{valueOrNa(market.liquidityUsd)}</td>
                            <td className="p-3 text-right">{valueOrNa(market.volume24hUsd)}</td>
                            <td className="p-3">
                              <a href={market.url} target="_blank" rel="noreferrer" className="text-terminal-link">
                                GeckoTerminal
                              </a>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="rounded-lg border border-[#503f20] bg-[#18150e] p-5">
                <h2 className="font-semibold text-[#e1bf67]">Smart Money</h2>
                <p className="mt-2 text-sm text-[#b2a98f]">
                  Current-holding and confirmed purchase/sale attribution requires a supplied
                  token-holder and transaction dataset. No wallet activity is fabricated.
                  N/A until verified onchain attribution is available.
                </p>
              </section>

              <footer className="flex flex-wrap gap-4 text-xs text-terminal-muted">
                <a href={asset.coingeckoUrl} target="_blank" rel="noreferrer" className="text-terminal-link">CoinGecko</a>
                <a href={asset.geckoterminalUrl} target="_blank" rel="noreferrer" className="text-terminal-link">GeckoTerminal</a>
                <a href={asset.solscanUrl} target="_blank" rel="noreferrer" className="text-terminal-link">Solscan</a>
                {asset.officialDocumentationUrl && (
                  <a href={asset.officialDocumentationUrl} target="_blank" rel="noreferrer" className="text-terminal-link">Official Documentation</a>
                )}
              </footer>
            </>
          ) : null}
        </div>
      </main>
    </DashboardShell>
  );
}
