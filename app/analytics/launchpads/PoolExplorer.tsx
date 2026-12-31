import DashboardShell from '@/components/DashboardShell';
import { ShimmeringText } from '@/components/bklit/shimmering-text';
import { DataIssue, utc } from '@/components/AnalyticsView';
import { resolveCoinGeckoConfig } from '@/lib/coingecko';
import { poolSample, type PoolKind, type SampleMode } from '@/lib/launchpadSample';
import { PoolList } from './PoolList';
import { SampleRefresh } from './SampleRefresh';
import RubberSegment from '@/components/react-bits/RubberSegment';
import { Suspense } from 'react';
import styles from './launchpads.module.css';

const samples = [
  ['both', 'Combined', 'M3 7l9-4 9 4-9 4-9-4Zm0 5 9 4 9-4M3 17l9 4 9-4'],
  ['new', 'New', 'M10 4l2.4 6.6L19 13l-6.6 2.4L10 22l-2.4-6.6L1 13l6.6-2.4L10 4Zm9-3v6m-3-3h6'],
  ['trending', 'Trending', 'M3 17l7-7 4 4 7-8m-7 0h7v7'],
].map(([key, name, path]) => ({
  id: 'sample-' + key, href: '?sample=' + key,
  label: <><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round"><path d={path} /></svg>{name}</>,
}));

async function Sample({ mode, kind }: { mode: SampleMode; kind: PoolKind }) {
  const { groups, limit, networkPages, coverage, total, partialDetails, tokenTime } = await poolSample(mode, kind);
  const checkedAt = Date.now();
  const missing = coverage.filter(s => s.loaded < s.requested);
  const times = coverage.flatMap(s => s.fetchedAt ? [s.fetchedAt] : []);
  if (tokenTime) times.push(tokenTime);
  const dexTimes = coverage.flatMap(s => s.key !== 'new' && s.key !== 'trending' && s.fetchedAt ? [s.fetchedAt] : []);
  return (
    <>
      <SampleRefresh fetchedAt={times.length ? Math.min(...times) : null} checkedAt={checkedAt} />
      {missing.length > 0 && <DataIssue>Incomplete sample. Could not load {missing.map(s => s.key + ' pools (' + s.loaded + '/' + s.requested + ' pages loaded)').join(', ')}.</DataIssue>}
      {partialDetails && <DataIssue>Some graduation data is unavailable. Pool metrics are still shown.</DataIssue>}
      {total > 0 ? <PoolList newest={mode === 'new'} kind={kind} sample={groups} checkedAt={checkedAt} />
        : <DataIssue>No pools in this sample. Try another pool list.</DataIssue>}
      <footer className="space-y-1 text-xs leading-5 text-terminal-muted">
        <p>CoinGecko / GeckoTerminal · {resolveCoinGeckoConfig().dataSource} · Up to {limit} unique pools · {mode === 'both' ? 'New, trending and top pools by venue' : networkPages + ' network pages before venue filtering'}</p>
        {coverage.map(s => (s.key === 'new' || s.key === 'trending') && s.fetchedAt && <p key={s.key}>{s.key} pools fetched {utc(s.fetchedAt)}</p>)}
        {dexTimes.length > 0 && <p>Top pools by venue fetched {utc(Math.min(...dexTimes))}</p>}
        {tokenTime && <p>Token details fetched {utc(tokenTime)}</p>}
        <p>{kind === 'launchpads'
          ? 'Graduation tracks the base token on Pump.fun, Raydium LaunchLab and Meteora DBC.'
          : 'Turnover compares 24h trading volume with current pool liquidity. Pool creation may differ from the token launch date.'}</p>
      </footer>
    </>
  );
}

export type ExplorerProps = { searchParams: Promise<{ sample?: string }> };

export async function PoolExplorer({ searchParams: query, kind }: ExplorerProps & { kind: PoolKind }) {
  const launches = kind === 'launchpads';
  const title = launches ? 'Launchpads' : 'Liquidity Pools';
  const searchParams = await query;
  const mode = searchParams.sample === 'new' || searchParams.sample === 'trending' ? searchParams.sample : 'both';
  return (
    <DashboardShell title={title}>
      <main className={styles.page}>
        <div className={styles.intro}>
          <header className="space-y-2">
            <p className="uppercase">Solana analytics</p>
            <h1>{title}</h1>
            <p className="text-sm">{launches
              ? 'Track new token launches and progress toward graduation.'
              : 'Compare liquidity, trading volume and turnover across Solana DEXs.'}</p>
          </header>
          <RubberSegment label="Pool sample" items={samples} value={'sample-' + mode} panelId="pools" />
        </div>
        <div id="pools" role="tabpanel" aria-labelledby={'sample-' + mode} tabIndex={0} className="space-y-5">
          <Suspense key={mode} fallback={<p role="status" className="terminal-panel p-5 text-sm"><ShimmeringText text="Loading pools…" /></p>}>
            <Sample kind={kind} mode={mode} />
          </Suspense>
        </div>
      </main>
    </DashboardShell>
  );
}
