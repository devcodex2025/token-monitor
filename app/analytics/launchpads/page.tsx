import { AnalyticsView, DataIssue, Metrics, utc } from '@/components/AnalyticsView';
import { fetchSolanaNewPools, fetchSolanaTokensMulti, fetchSolanaTrendingPools, resolveCoinGeckoConfig } from '@/lib/coingecko';
import { launchGroups, observedPools, venues } from '@/lib/launchpads';
import { formatUsd } from '@/lib/tokenDisplay';

export const metadata = { title: 'Solana launchpads | Token Monitor', robots: { index: false, follow: true } };

const sources = { new: fetchSolanaNewPools, trending: fetchSolanaTrendingPools };

async function Sample({ mode }: { mode: 'new' | 'trending' | 'both' }) {
  const requested = mode === 'both' ? (['new', 'trending'] as const) : [mode];
  const batches = await Promise.all(requested.map(async key => {
    const result = await sources[key]().catch(() => null);
    return { key, result: Array.isArray(result?.data) ? result : null };
  }));
  const pools = observedPools(batches.flatMap(b => b.result?.data ?? []));
  const classified = pools.filter(p => venues.has(p.dex));
  const mints = Array.from(new Set(classified.flatMap(p => p.mint ? [p.mint] : [])));
  const data = mints.length ? await fetchSolanaTokensMulti(mints).catch(() => null) : null;
  const groups = launchGroups(pools, data?.tokens ?? []);
  const reported = new Set(groups.flatMap(g => g.rows.flatMap(row =>
    row.mint && (row.completed !== null || row.graduation !== null) ? [row.mint] : [])));
  return (
    <>
      {batches.filter(b => !b.result).map(({ key }) => <DataIssue key={key}>Could not load {key} pools. Retry this sample shortly.</DataIssue>)}
      {pools.length ? (
        <>
          <Metrics items={[
            ['Unique pools', pools.length],
            ['Launch venue identified', classified.length],
            ['Unclassified', pools.length - classified.length],
            ['Mints with curve data', reported.size + ' / ' + mints.length],
          ]} />
          {mints.length > 0 && !data && <DataIssue>Graduation data is unavailable. Pool metrics are still shown.</DataIssue>}
          {groups.map(group => (
            <details open={group.venue !== 'Unclassified' || !classified.length} key={group.venue} className="terminal-panel">
              <summary className="cursor-pointer p-4 font-semibold">
                {group.venue} · {group.rows.length} pools
                <span className="ml-3 inline-block text-xs font-normal text-terminal-secondary">
                  {formatUsd(group.volume)} volume in 24h · {group.measured}/{group.rows.length} reporting
                </span>
              </summary>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-right text-sm">
                  <thead className="bg-terminal-bg/60 text-xs text-terminal-muted">
                    <tr>{['Pair / DEX ID', 'Pool created', '24h volume', 'Liquidity', 'Token graduation', 'History'].map(label =>
                      <th scope="col" key={label} className="p-3 first:text-left">{label}</th>)}</tr>
                  </thead>
                  <tbody>{group.rows.map(row => (
                    <tr key={row.address} className="border-t border-terminal-border hover:bg-terminal-hover">
                      <td className="max-w-[16rem] break-all p-3 text-left">
                        <a className="font-medium text-terminal-link" href={'https://www.geckoterminal.com/solana/pools/' + encodeURIComponent(row.address)}>{row.name} ↗</a>
                        <div className="mt-1 font-mono text-xs text-terminal-muted">{row.dex || 'No DEX ID'}</div>
                      </td>
                      <td className="whitespace-nowrap p-3 text-xs text-terminal-secondary">{row.created === null ? 'N/A' : utc(row.created)}</td>
                      <td className="p-3 font-mono">{formatUsd(row.volume)}</td>
                      <td className="p-3 font-mono">{formatUsd(row.reserve)}</td>
                      <td className="p-3">
                        {row.completed ? 'Graduated' : row.graduation !== null ?
                          <div className="ml-auto w-28">
                            {row.graduation.toFixed(2)}%
                            <div className="mt-1 h-1 rounded bg-terminal-line"><div className="h-full rounded bg-terminal-accent" style={{ width: row.graduation + '%' }} /></div>
                          </div> : row.completed === false ? 'In progress' : 'N/A'}
                      </td>
                      <td className="p-3">{row.mint ? <a className="text-terminal-link" href={'/analytics/lifecycle?mint=' + row.mint}>Lifecycle</a> : 'N/A'}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </details>
          ))}
        </>
      ) : batches.some(b => b.result) && <DataIssue>No pools in this sample. Try another pool list.</DataIssue>}
      <footer className="space-y-1 text-xs leading-5 text-terminal-muted">
        <p>CoinGecko / GeckoTerminal · {resolveCoinGeckoConfig().dataSource} · first page per list</p>
        {batches.map(b => b.result && <p key={b.key}>{b.key} pools fetched {utc(b.result.fetchedAt)}</p>)}
        {data?.fetchedAt && <p>Token details fetched {utc(data.fetchedAt)}</p>}
        <p>Only pump-fun and meteora-dbc identify direct curve venues. An AMM such as PumpSwap does not establish where a token launched. Graduation refers to the base token. Pool creation dates do not establish token age or survival.</p>
      </footer>
    </>
  );
}

export default async function Page({ searchParams: query }: { searchParams: Promise<{ sample?: string }> }) {
  const searchParams = await query;
  const mode = searchParams.sample === 'new' || searchParams.sample === 'trending' ? searchParams.sample : 'both';
  return (
    <AnalyticsView title="Launchpads" description="Compare Solana launch curves by trading volume, liquidity and graduation progress. Expand a venue to inspect its pools."
      controls={<nav aria-label="Pool sample" className="flex flex-wrap gap-2 text-sm">
        {['both', 'new', 'trending'].map(key => (
          <a key={key} href={'?sample=' + key} aria-current={mode === key ? 'page' : undefined}
            className="rounded-lg border border-terminal-border px-4 py-2 capitalize hover:bg-terminal-hover aria-[current=page]:border-terminal-outline aria-[current=page]:bg-terminal-selected aria-[current=page]:text-terminal-link">
            {key === 'both' ? 'Combined' : key}
          </a>
        ))}
      </nav>}>
      <Sample mode={mode} />
    </AnalyticsView>
  );
}
