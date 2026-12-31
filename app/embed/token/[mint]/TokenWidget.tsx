'use client';

import AssetLogo from '@/components/AssetLogo';
import { formatUsd, snapshotTimes, type SnapshotTimes } from '@/lib/tokenDisplay';
import { useEffect, useState } from 'react';

interface TokenWidgetPayload {
  token: {
    name: string;
    symbol: string;
    imageUrl?: string | null;
    availability: { price: boolean; reserve: boolean; volume24h: boolean; flow24h: boolean };
    priceUsd: number;
    totalReserveInUsd: number;
    volume24hUsd: number;
    netFlow24h: { sentiment: string };
  } | null;
  meta: SnapshotTimes & { source: string; generatedAt: number };
}

export default function TokenWidget({
  params,
}: {
  params: { mint: string };
}) {
  const [result, setResult] = useState<TokenWidgetPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/v1/tokens/${encodeURIComponent(params.mint)}`)
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || 'Failed to load token widget.');
        setResult(payload as TokenWidgetPayload);
      })
      .catch((cause) => {
        setError(cause instanceof Error ? cause.message : 'Failed to load token widget.');
      })
      .finally(() => setLoading(false));
  }, [params.mint]);

  return (
    <main className="min-h-screen bg-terminal-side p-3 font-sans text-[#e5eaf3]">
      <section className="mx-auto max-w-xl rounded-xl border border-terminal-line bg-terminal-panel p-4">
        <p className="text-[10px] uppercase tracking-[0.16em] text-terminal-accent">Solana token</p>
        <h1 className="mt-1 text-lg font-bold text-white">
          {result?.token && <AssetLogo mint={params.mint} src={result?.token.imageUrl} symbol={result?.token.symbol} size={24}/>} {result?.token ? `${result.token.symbol} · ${result.token.name}` : 'Token snapshot'}
        </h1>
        <p className="mt-1 truncate font-mono text-[10px] text-[#8290a4]">{params.mint}</p>

        {loading && <p className="mt-5 text-sm text-[#8e9db1]">Loading live provider data…</p>}
        {error && (
          <p role="alert" className="mt-4 rounded border border-[#703b45] bg-[#2a161d] p-3 text-sm text-[#f09aa6]">
            {error}
          </p>
        )}
        {result?.token && (
          <dl className="mt-5 grid grid-cols-2 gap-3">
            {[
              ['Price', formatUsd(result.token.priceUsd, result.token.availability.price)],
              ['Liquidity', formatUsd(result.token.totalReserveInUsd, result.token.availability.reserve)],
              ['24h volume', formatUsd(result.token.volume24hUsd, result.token.availability.volume24h)],
              ['24h flow', result.token.availability.flow24h ? result.token.netFlow24h.sentiment : 'N/A'],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-terminal-line bg-terminal-side p-3">
                <dt className="text-[10px] uppercase text-[#8290a4]">{label}</dt>
                <dd className="mt-1 font-mono text-sm text-white">{value}</dd>
              </div>
            ))}
          </dl>
        )}

        {result?.meta && (
          <footer className="mt-4 flex flex-wrap justify-between gap-2 border-t border-terminal-line pt-3 text-[10px] text-[#8290a4]">
            <span>{result.meta.source} · {snapshotTimes(result.meta)}</span>
            <a
              href={`/tokens/${encodeURIComponent(params.mint)}#buy-swap`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-terminal-link"
            >
              Buy / Swap ↗
            </a>
            <a
              href={`/tokens/${encodeURIComponent(params.mint)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-terminal-link"
            >
              Open details ↗
            </a>
            <span>Market &amp; Onchain Data powered by CoinGecko API</span>
          </footer>
        )}
      </section>
    </main>
  );
}
