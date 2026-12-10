import Link from 'next/link';
import { Metadata } from 'next';
import { getTokenShareData } from '@/lib/tokenShare';

export const dynamic = 'force-dynamic';

function formatUsd(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) {
    return 'Unavailable';
  }
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(2)}K`;
  return `$${value.toFixed(6)}`;
}

export async function generateMetadata({
  params,
}: {
  params: { mint: string };
}): Promise<Metadata> {
  const result = await getTokenShareData(params.mint);
  const title = result.token
    ? `${result.token.symbol} (${result.token.name}) · Token Monitor`
    : 'Solana Token Research · Token Monitor';
  const description = result.token
    ? `${result.token.symbol} token snapshot: price ${formatUsd(result.token.priceUsd)}, liquidity ${formatUsd(result.token.totalReserveInUsd)}, 24h volume ${formatUsd(result.token.volume24hUsd)}. Source coverage is shown on the report.`
    : result.error || 'Live token data is unavailable.';

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: 'article',
      images: [`/share/token/${encodeURIComponent(params.mint)}/opengraph-image`],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [`/share/token/${encodeURIComponent(params.mint)}/opengraph-image`],
    },
  };
}

export default async function ShareTokenPage({
  params,
}: {
  params: { mint: string };
}) {
  const result = await getTokenShareData(params.mint);
  const token = result.token;

  return (
    <main className="min-h-screen bg-[#070b12] p-5 text-[#e5eaf3] md:p-10">
      <article className="mx-auto max-w-3xl rounded-xl border border-[#1a2637] bg-[#0b111c] p-6 md:p-8">
        <p className="text-xs uppercase tracking-[0.16em] text-[#59a7ff]">
          Token Monitor · Public Research Snapshot
        </p>
        <h1 className="mt-2 text-2xl font-bold text-white">
          {token ? `${token.symbol} · ${token.name}` : 'Solana Token Research'}
        </h1>
        <p className="mt-2 break-all font-mono text-xs text-[#8e9db1]">{params.mint}</p>

        {result.error && (
          <div role="alert" className="mt-5 rounded border border-[#703b45] bg-[#2a161d] p-3 text-sm text-[#f09aa6]">
            {result.error}
          </div>
        )}

        {token && (
          <dl className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3">
            {[
              ['Price USD', formatUsd(token.priceUsd)],
              ['Liquidity', formatUsd(token.totalReserveInUsd)],
              ['24h volume', formatUsd(token.volume24hUsd)],
              ['Market cap', formatUsd(token.marketCapUsd)],
              ['FDV', formatUsd(token.fdvUsd)],
              ['24h flow', token.netFlow24h.sentiment],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-[#1a2637] bg-[#101827] p-4">
                <dt className="text-[10px] uppercase tracking-wider text-[#718096]">{label}</dt>
                <dd className="mt-1 font-mono text-sm font-semibold text-white">{value}</dd>
              </div>
            ))}
          </dl>
        )}

        <p className="mt-5 text-xs leading-5 text-[#8290a4]">
          Current provider snapshot, not historical research. Data source and coverage can be
          checked on the full token page. This is not investment advice.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#1a2637] pt-4 text-xs">
          <div className="flex flex-wrap gap-4">
            <Link href={`/tokens/${encodeURIComponent(params.mint)}`} className="text-[#79bfff] hover:underline">
              Open full token intelligence →
            </Link>
            <a href={`/api/v1/tokens/${encodeURIComponent(params.mint)}/export?format=csv`} className="text-[#79bfff] hover:underline">
              Download CSV
            </a>
            <a href={`/api/v1/tokens/${encodeURIComponent(params.mint)}/export?format=json`} className="text-[#79bfff] hover:underline">
              Download JSON
            </a>
          </div>
          <span className="text-[#718096]">Market &amp; Onchain Data powered by CoinGecko API</span>
        </div>
      </article>
    </main>
  );
}
