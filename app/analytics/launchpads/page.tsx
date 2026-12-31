import DashboardShell from '@/components/DashboardShell';
import { ShimmeringText } from '@/components/bklit/shimmering-text';
import { DataIssue, utc } from '@/components/AnalyticsView';
import { buildIncludedMaps, fetchSolanaNewPools, fetchSolanaTokensMulti, fetchSolanaTrendingPools, resolveCoinGeckoConfig } from '@/lib/coingecko';
import { dexLogo, launchGroups, observedPools, venues } from '@/lib/launchpads';
import AssetLogo from '@/components/AssetLogo';
import { DexLogo } from '@/components/DexLogo';
import { formatUsd } from '@/lib/tokenDisplay';
import RubberSegment from '@/components/react-bits/RubberSegment';
import { Suspense } from 'react';
import { Graduation } from './Graduation';
import './graduation.css';
import styles from './launchpads.module.css';

export const metadata = { title: 'Solana launchpads | Token Monitor', robots: { index: false, follow: true } };

const sources = { new: fetchSolanaNewPools, trending: fetchSolanaTrendingPools };

const samples = [
  ['both', 'Combined', 'M3 7l9-4 9 4-9 4-9-4Zm0 5 9 4 9-4M3 17l9 4 9-4'],
  ['new', 'New', 'M10 4l2.4 6.6L19 13l-6.6 2.4L10 22l-2.4-6.6L1 13l6.6-2.4L10 4Zm9-3v6m-3-3h6'],
  ['trending', 'Trending', 'M3 17l7-7 4 4 7-8m-7 0h7v7'],
].map(([key, name, path]) => ({
  id: 'sample-' + key, href: '?sample=' + key,
  label: <><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round"><path d={path} /></svg>{name}</>,
}));

function Share({ label, value, total, showTotal }: { label: string; value: number; total: number; showTotal?: boolean }) {
  const percent = total ? 100 * value / total : null;
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {percent === null ? 'N/A' : value}{showTotal && total > 0 && <small> / {total}</small>}
        {percent !== null && (
          <span className={styles.ring}>
            <svg viewBox="0 0 48 48" fill="none" strokeWidth="3" aria-hidden="true">
              <circle cx="24" cy="24" r="21" stroke="var(--edge)" />
              <circle cx="24" cy="24" r="21" stroke="currentColor" pathLength="100"
                strokeDasharray={percent + ' 100'} transform="rotate(-90 24 24)" />
            </svg>
            {Math.round(percent)}%
          </span>
        )}
      </dd>
    </div>
  );
}

function money(value: number | null) {
  return value !== null && value >= 1 && value < 1000 ? '$' + value.toFixed(2) : formatUsd(value);
}

type Group = ReturnType<typeof launchGroups>[number];

function Pair({ row }: { row: Group['rows'][number] }) {
  const separator = row.name.indexOf(' / ');
  const base = separator < 0 ? row.name : row.name.slice(0, separator);
  const quote = separator < 0 ? '' : row.name.slice(separator + 3);
  return (
    <div className={styles.pair}>
      <span className="relative inline-flex shrink-0" aria-hidden="true">
        <AssetLogo src={row.baseImage} symbol={base} size={36} />
        {row.quoteImage && <span className="absolute -bottom-1 -right-1 inline-flex rounded-full bg-terminal-panel p-0.5">
          <AssetLogo src={row.quoteImage} symbol={quote || '?'} size={16} />
        </span>}
      </span>
      <div>
        <a href={'https://www.geckoterminal.com/solana/pools/' + encodeURIComponent(row.address)}>
          {base}{quote && <span> / {quote}</span>} <span aria-hidden="true">↗</span>
        </a>
        <div className="mt-1 flex items-center gap-1.5 text-xs text-terminal-muted">
          <span aria-hidden="true"><DexLogo dexName={row.dex} dexLogo={dexLogo(row.dex)} size={15} /></span>
          {row.dex || 'No DEX ID'}
        </div>
      </div>
    </div>
  );
}

function Venue({ group, expanded }: { group: Group; expanded: boolean }) {
  const count = group.rows.length;
  return (
    <details open={expanded} className={styles.venue}>
      <summary>
        <span className={styles.venueName}>
          {group.venue !== 'Unclassified' && <span aria-hidden="true">
            <DexLogo dexName={group.venue} dexLogo={group.logo} size={26} />
          </span>}
          {group.venue}
          <small>{count} {count === 1 ? 'pool' : 'pools'}</small>
        </span>
        <span className={styles.volume}>24h volume <strong>{money(group.volume)}</strong></span>
        <span className={styles.coverage}>{group.measured}/{count} reporting</span>
        <svg className={styles.chevron} viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7">
          <path d="m5 8 5 5 5-5" />
        </svg>
      </summary>
      <table className={styles.pools} aria-label={group.venue + ' pools'}>
        <thead>
          <tr>
            <th scope="col">Pair / DEX</th>
            <th scope="col">Pool created</th>
            <th scope="col" aria-sort="descending">24h volume <span aria-hidden="true">↓</span></th>
            <th scope="col">Liquidity</th>
            <th scope="col">{group.category === 'Launchpads' ? 'Token graduation' : '24h vol / liquidity'}</th>
            <th scope="col">History</th>
          </tr>
        </thead>
        <tbody>{group.rows.map(row => (
          <tr key={row.address}>
            <td><Pair row={row} /></td>
            <td data-label="Pool created">
              {row.created === null ? 'N/A' : <time dateTime={new Date(row.created).toISOString()}>
                {utc(row.created).slice(0, 10)} <span>{utc(row.created).slice(11)}</span>
              </time>}
            </td>
            <td data-label="24h volume">{money(row.volume)}</td>
            <td data-label="Liquidity">{money(row.reserve)}</td>
            {group.category === 'Launchpads'
              ? <td data-label="Token graduation"><Graduation {...row} /></td>
              : <td data-label="24h vol / liquidity">{row.volume !== null && row.reserve ? (row.volume / row.reserve).toFixed(2) + '×' : 'N/A'}</td>}
            <td>{row.mint ? <a className={styles.lifecycle} href={'/analytics/lifecycle?mint=' + row.mint}>
              Lifecycle <span aria-hidden="true">→</span>
            </a> : 'N/A'}</td>
          </tr>
        ))}</tbody>
      </table>
    </details>
  );
}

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
  const { tokensById } = buildIncludedMaps(batches.flatMap(b => b.result?.included ?? []));
  const groups = launchGroups(pools, data?.tokens ?? [], Array.from(tokensById.values()));
  const reported = new Set(groups.flatMap(g => g.rows.flatMap(row =>
    row.mint && (row.completed !== null || row.graduation !== null) ? [row.mint] : [])));
  return (
    <>
      {batches.filter(b => !b.result).map(({ key }) => <DataIssue key={key}>Could not load {key} pools. Retry this sample shortly.</DataIssue>)}
      {pools.length ? (
        <>
          <dl className={styles.stats}>
            <div>
              <dt>Unique pools</dt>
              <dd>{pools.length}
                <svg aria-hidden="true" viewBox="0 0 48 48" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
                  {[12, 6, 0].map(y => <path key={y} transform={'translate(0 ' + y + ')'} fill="currentColor"
                    fillOpacity={0.12 + y / 70} d="M4 18 24 7l20 11-20 11Z" />)}
                </svg>
              </dd>
            </div>
            <Share label="Launchpad pools" value={classified.length} total={pools.length} />
            <Share label="DEX pools" value={groups.filter(g => g.category === 'DEXs').reduce((n, g) => n + g.rows.length, 0)} total={pools.length} />
            <Share label="Mints with curve data" value={reported.size} total={mints.length} showTotal />
          </dl>
          {mints.length > 0 && !data && <DataIssue>Graduation data is unavailable. Pool metrics are still shown.</DataIssue>}
          {['Launchpads', 'DEXs', 'Other pools'].map(category => {
            const matching = groups.filter(group => group.category === category);
            return matching.length > 0 && <section key={category} className={styles.category}>
              <h2>{category} <small>{matching.length === 1 ? '1 group' : matching.length + ' groups'}</small></h2>
              {matching.map((group, index) => <Venue key={group.venue} group={group} expanded={index === 0} />)}
            </section>;
          })}
        </>
      ) : batches.some(b => b.result) && <DataIssue>No pools in this sample. Try another pool list.</DataIssue>}
      <footer className="space-y-1 text-xs leading-5 text-terminal-muted">
        <p>CoinGecko / GeckoTerminal · {resolveCoinGeckoConfig().dataSource} · first page per list</p>
        {batches.map(b => b.result && <p key={b.key}>{b.key} pools fetched {utc(b.result.fetchedAt)}</p>)}
        {data?.fetchedAt && <p>Token details fetched {utc(data.fetchedAt)}</p>}
        <p>Graduation tracks the base token on Pump.fun, Raydium LaunchLab and Meteora DBC. A DEX identifies where a pair trades. Its pool creation date may differ from the token launch date.</p>
      </footer>
    </>
  );
}

export default async function Page({ searchParams: query }: { searchParams: Promise<{ sample?: string }> }) {
  const searchParams = await query;
  const mode = searchParams.sample === 'new' || searchParams.sample === 'trending' ? searchParams.sample : 'both';
  return (
    <DashboardShell title="Launchpads">
      <main className={styles.page}>
        <div className={styles.intro}>
          <header className="space-y-2">
            <p className="uppercase">Solana analytics</p>
            <h1>Launchpads</h1>
            <p className="text-sm">Track token graduation and compare liquidity across Solana DEXs.</p>
          </header>
          <RubberSegment label="Pool sample" items={samples} value={'sample-' + mode} panelId="pools" />
        </div>
        <div id="pools" role="tabpanel" aria-labelledby={'sample-' + mode} tabIndex={0} className="space-y-5">
          <Suspense key={mode} fallback={<p role="status" className="terminal-panel p-5 text-sm"><ShimmeringText text="Loading pools…" /></p>}>
            <Sample mode={mode} />
          </Suspense>
        </div>
      </main>
    </DashboardShell>
  );
}
