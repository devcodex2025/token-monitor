import { notFound } from 'next/navigation';
import DashboardShell from '@/components/DashboardShell';
import AssetLogo from '@/components/AssetLogo';
import AssetSwapCard from '@/components/AssetSwapCard';
import MarketChart from '@/components/MarketChart';
import { marketOverview, marketHistory } from '@/lib/coingecko';

export const dynamic = 'force-dynamic';
const coins = [
  { id: 'bitcoin', name: 'Bitcoin', symbol: 'BTC' },
  { id: 'ethereum', name: 'Ethereum', symbol: 'ETH' },
  { id: 'solana', name: 'Solana', symbol: 'SOL' },
];
type Props = { params: Promise<{ coin: string }> };
function getCoin(id: string) {
  return coins.find((c) => c.id === id) ?? notFound();
}
export async function generateMetadata({ params }: Props) {
  return {
    title: getCoin((await params).coin).name + ' price chart in USD | Token Monitor',
    robots: { index: false, follow: true },
  };
}
export default async function CoinPage({ params }: Props) {
  const coin = getCoin((await params).coin);
  const [quotes, history] = await Promise.all([
    marketOverview().catch(() => []),
    marketHistory(coin.id).catch(() => []),
  ]);
  const quote = quotes.find((q) => q.id === coin.id);
  const compact = (value?: number | null) =>
    value == null
      ? '—'
      : value.toLocaleString('en-US', {
          notation: 'compact',
          style: 'currency',
          currency: 'USD',
          maximumFractionDigits: 2,
        });
  return (
    <DashboardShell title="Crypto markets">
      <main className="mx-auto max-w-[1500px] space-y-5 p-4 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <AssetLogo src={quote?.image} symbol={coin.symbol} size={46} />
            <div>
              <a className="text-xs text-terminal-link" href="/">
                ← Markets
              </a>
              <h1 className="text-2xl font-semibold">
                {coin.name} <span className="text-base text-terminal-muted">{coin.symbol}</span>
              </h1>
            </div>
          </div>
          <nav className="flex gap-2 text-xs" aria-label="Crypto markets">
            {coins.map((c) => (
              <a
                key={c.id}
                href={'/markets/' + c.id}
                aria-current={c.id === coin.id ? 'page' : undefined}
                className={
                  'rounded-full border px-4 py-2 ' +
                  (c.id === coin.id
                    ? 'border-terminal-outline bg-terminal-selected text-terminal-link'
                    : 'border-terminal-border hover:bg-terminal-hover')
                }
              >
                {c.symbol}
              </a>
            ))}
          </nav>
        </div>
        {coin.id === 'solana' ? (
          <section className="grid gap-5 lg:grid-cols-3">
            <div className="min-w-0 lg:col-span-2">
              <MarketChart
                key={coin.id}
                symbol={coin.symbol}
                history={history}
                price={quote?.price ?? null}
                change={quote?.change ?? null}
              />
            </div>
            <AssetSwapCard
              mint="So11111111111111111111111111111111111111112"
              symbol="SOL"
              name="Solana"
              assetType="token"
            />
          </section>
        ) : (
          <MarketChart
            key={coin.id}
            symbol={coin.symbol}
            history={history}
            price={quote?.price ?? null}
            change={quote?.change ?? null}
          />
        )}
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          {[
            ['Market cap', compact(quote?.marketCap)],
            ['24h volume', compact(quote?.volume)],
            ['Quote updated', quote ? new Date(quote.updated).toUTCString() : 'Unavailable'],
          ].map(([label, value]) => (
            <div key={label} className="rounded-2xl border border-terminal-border bg-terminal-panel p-5">
              <dt className="text-xs text-terminal-muted">{label}</dt>
              <dd className="mt-2 font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
        <a href="/analytics" className="inline-block text-sm text-terminal-link">
          Explore Solana token analytics →
        </a>
      </main>
    </DashboardShell>
  );
}
