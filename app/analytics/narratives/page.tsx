import { AnalyticsView, DataIssue, Metrics, utc } from '@/components/AnalyticsView';
import { loadNarratives, themes } from '@/lib/narratives';
import { formatUsd } from '@/lib/tokenDisplay';

export const metadata = { title: 'Solana narratives | Token Monitor', robots: { index: false, follow: true } };

async function Activity({ field }: { field: 'volume' | 'reserve' }) {
  const report = await loadNarratives().catch(() => null);
  if (!report) return <DataIssue>Could not load the CoinGecko token registry. <a className="text-terminal-link" href="">Retry</a></DataIssue>;
  const { rows, unique, shared, covered, fetchedAt, failed } = report;
  rows.sort((a, b) => (b[field].value ?? -1) - (a[field].value ?? -1));
  const scale = rows[0]?.[field].value || 1;
  return (
    <>
      <Metrics items={[
        ['Categories loaded', rows.length + ' / ' + themes.length],
        ['Unique Solana mints', unique],
        ['In multiple groups', shared],
        ['With 24h volume', covered + ' / ' + unique],
      ]} />
      {failed.length > 0 && <DataIssue>Categories unavailable: {failed.join(', ')}. <a className="text-terminal-link" href="">Retry</a></DataIssue>}
      {!unique && rows.length > 0 && <DataIssue>No Solana mints matched the sampled categories.</DataIssue>}
      {unique > 0 && !fetchedAt && <DataIssue>Onchain values unavailable. You can still inspect the category members.</DataIssue>}
      {rows.length > 0 && (
        <section className="terminal-panel divide-y divide-terminal-border">
          <div className="flex flex-wrap items-center justify-between gap-3 p-4">
            <h2 className="font-semibold">Activity by narrative</h2>
            <nav aria-label="Rank categories by" className="flex gap-2 text-sm">
              {(['volume', 'reserve'] as const).map(key => (
                <a key={key} href={'?sort=' + key} aria-current={key === field ? 'page' : undefined}
                  className="rounded-lg border border-terminal-border px-3 py-2 hover:bg-terminal-hover aria-[current=page]:bg-terminal-selected aria-[current=page]:text-terminal-link">
                  {key === 'volume' ? '24h volume' : 'Liquidity'}
                </a>
              ))}
            </nav>
          </div>
          {rows.map(row => (
            <details key={row.id} className="group">
              <summary className="cursor-pointer list-none p-4">
                <div className="grid items-center gap-3 sm:grid-cols-[minmax(150px,1fr)_2fr_140px]">
                  <span className="font-medium"><span className="mr-2 inline-block text-terminal-accent group-open:rotate-90">▸</span>{row.title}</span>
                  <div className="h-2 overflow-hidden rounded bg-terminal-line">
                    <div className="h-full rounded bg-terminal-accent" style={{ width: 100 * (row[field].value ?? 0) / scale + '%' }} />
                  </div>
                  <span className="font-mono sm:text-right">{formatUsd(row[field].value)}
                    <span className="block text-xs text-terminal-muted">{row[field].count}/{row.members.length} measured</span>
                  </span>
                </div>
              </summary>
              <div className="overflow-x-auto bg-terminal-bg/50 px-4 pb-3">
                <table className="w-full text-right text-sm">
                  <thead className="text-xs text-terminal-muted">
                    <tr><th className="py-3 text-left">Token</th><th className="px-2">24h volume</th><th>Liquidity</th></tr>
                  </thead>
                  <tbody>{row.members.map(member => (
                    <tr key={member.mint} className="border-t border-terminal-border">
                      <td className="break-all py-2 text-left">
                        <a href={'/tokens/' + member.mint} className="font-semibold text-terminal-link">{member.symbol}</a>
                        {member.shared && <span className="ml-2 text-xs text-terminal-muted">Shared</span>}
                        <span className="block text-xs text-terminal-secondary">{member.name}</span>
                      </td>
                      <td className="px-2 font-mono">{formatUsd(member.volume)}</td>
                      <td className="font-mono">{formatUsd(member.reserve)}</td>
                    </tr>
                  ))}</tbody>
                </table>
                <a className="text-xs text-terminal-link" href={'https://www.coingecko.com/en/categories/' + row.id}>
                  CoinGecko category ↗ · fetched {utc(row.fetchedAt)}
                </a>
              </div>
            </details>
          ))}
        </section>
      )}
      <footer className="space-y-2 text-xs leading-5 text-terminal-muted">
        <p>Each group includes up to six Solana mints from the top 100 coins by global 24h volume in its CoinGecko category. The bars compare measured Solana values with the largest group in this sample.</p>
        <p>Expand a category to see its members. Shared mints count once per matching group. Adding groups would double count their activity.</p>
        {fetchedAt && <p>Solana volume and reserves · CoinGecko / GeckoTerminal · fetched {utc(fetchedAt)}</p>}
      </footer>
    </>
  );
}

export default async function Page({ searchParams: query }: { searchParams: Promise<{ sort?: string }> }) {
  const searchParams = await query;
  return (
    <AnalyticsView title="Narratives" description="Compare trading volume and liquidity across Solana tokens grouped by CoinGecko category.">
      <Activity field={searchParams.sort === 'reserve' ? 'reserve' : 'volume'} />
    </AnalyticsView>
  );
}
