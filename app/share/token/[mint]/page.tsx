import AssetLogo from '@/components/AssetLogo';
import { formatUsd, snapshotTimes } from '@/lib/tokenDisplay';
import Link from 'next/link';
import { Metadata } from 'next';
import { getTokenShareData } from '@/lib/tokenShare';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ mint: string }>;
}): Promise<Metadata> {
  const { mint } = await params;
  const result = await getTokenShareData(mint);
  const title = result.token
    ? `${result.token.symbol} (${result.token.name}) · Token Monitor`
    : 'Solana Token Research · Token Monitor';
  const description = result.token
    ? `${result.token.symbol} token snapshot: price ${formatUsd(result.token.priceUsd, result.token.availability.price)}, liquidity ${formatUsd(result.token.totalReserveInUsd, result.token.availability.reserve)}, 24h volume ${formatUsd(result.token.volume24hUsd, result.token.availability.volume24h)}. Source coverage is shown on the report.`
    : result.error || 'Live token data is unavailable.';

  return {
    metadataBase: process.env.NEXTAUTH_URL ? new URL(process.env.NEXTAUTH_URL) : undefined,
    title,
    description,
    openGraph: {
      title,
      description,
      type: 'article',
      images: [`/share/token/${encodeURIComponent(mint)}/opengraph-image`],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [`/share/token/${encodeURIComponent(mint)}/opengraph-image`],
    },
  };
}

export default async function ShareTokenPage({
  params,
}: {
  params: Promise<{ mint: string }>;
}) {
  const { mint } = await params;
  const result = await getTokenShareData(mint);
  const token = result.token;

  return (
    <main className="min-h-screen bg-terminal-bg p-5 text-[#e5eaf3] md:p-10">
      <article className="mx-auto max-w-3xl rounded-xl border border-terminal-border bg-terminal-side p-6 md:p-8">
        <p className="text-xs uppercase tracking-[0.16em] text-terminal-accent">
          Token Monitor · Public Research Snapshot
        </p>
        <h1 className="mt-2 text-2xl font-bold text-white">
          {token && <AssetLogo mint={token.mint} src={token.imageUrl} symbol={token.symbol} size={24}/>} {token ? `${token.symbol} · ${token.name}` : 'Solana Token Research'}
        </h1>
        <p className="mt-2 break-all font-mono text-xs text-[#8e9db1]">{mint}</p>

        {result.error && (
          <div role="alert" className="mt-5 rounded border border-[#703b45] bg-[#2a161d] p-3 text-sm text-[#f09aa6]">
            {result.error}
          </div>
        )}

        {token && (
          <dl className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3">
            {[
              ['Price USD', formatUsd(token.priceUsd, token.availability.price)],
              ['Liquidity', formatUsd(token.totalReserveInUsd, token.availability.reserve)],
              ['24h volume', formatUsd(token.volume24hUsd, token.availability.volume24h)],
              ['Market cap', formatUsd(token.marketCapUsd)],
              ['FDV', formatUsd(token.fdvUsd)],
              ['24h flow', token.availability.flow24h ? token.netFlow24h.sentiment : 'N/A'],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-terminal-border bg-terminal-panel p-4">
                <dt className="text-[10px] uppercase tracking-wider text-terminal-muted">{label}</dt>
                <dd className="mt-1 font-mono text-sm font-semibold text-white">{value}</dd>
              </div>
            ))}
          </dl>
        )}

        <p className="mt-5 text-xs leading-5 text-[#8290a4]">
          Current provider snapshot, not historical research. Data source and coverage can be
          checked on the full token page. This is not investment advice.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-terminal-border pt-4 text-xs">
          <div className="flex flex-wrap gap-4">
            <Link href={`/tokens/${encodeURIComponent(mint)}#buy-swap`} className="text-terminal-link hover:underline">
              Buy / Swap with USDC or SOL →
            </Link>
            <Link href={`/tokens/${encodeURIComponent(mint)}`} className="text-terminal-link hover:underline">
              Open full token intelligence →
            </Link>
            <a href={`/api/v1/tokens/${encodeURIComponent(mint)}/export?format=csv`} className="text-terminal-link hover:underline">
              Download CSV
            </a>
            <a href={`/api/v1/tokens/${encodeURIComponent(mint)}/export?format=json`} className="text-terminal-link hover:underline">
              Download JSON
            </a>
          </div>
          <span className="text-terminal-muted">{result.meta && <>{result.meta.source} · {snapshotTimes(result.meta)}</>}</span>
        </div>
      </article>
    </main>
  );
}
