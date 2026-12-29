import DashboardShell from '@/components/DashboardShell';
import { participation } from '@/lib/adoption';
import { discoverTokenizedStocks } from '@/lib/tokenizedStocks';
import { postgres } from '@/lib/postgres';

export const dynamic = 'force-dynamic';
export const metadata = { robots: { index: false, follow: true } };

async function holderHistory() {
  return await postgres.prepare(`
    SELECT mint_address AS mint, observed_at AS time, holders
    FROM token_monitor.stock_market_snapshots
    WHERE holders IS NOT NULL AND holders >= 0 AND observed_at >= ?
    ORDER BY observed_at DESC LIMIT 100
  `).all(Date.now() - 30 * 86400000) as { mint: string; time: number; holders: number }[];
}

export default async function Page() {
  const [catalog, history] = await Promise.all([
    discoverTokenizedStocks().catch(() => null), holderHistory().catch(() => null),
  ]);
  const groups = participation(catalog?.assets ?? []);
  return (
    <DashboardShell title="Tokenized Stock Adoption">
      <main className="mx-auto max-w-6xl space-y-5 p-5">
        <h1 className="text-2xl font-bold">Tokenized stock adoption</h1>
        <section className="terminal-panel space-y-3 p-5">
          <h2 className="font-semibold">Trading participation by issuer · 24h</h2>
          <p className="text-sm text-terminal-muted">Share of listings reporting positive volume among those with volume data. Trading activity cannot identify unique investors.</p>
          {!catalog ? <p role="alert">Catalog unavailable. Reload to retry.</p> :
            <p className="text-xs">{catalog.sourceStatus} · {new Date(catalog.checkedAt).toISOString()} · {groups.length} issuers</p>}
          {groups.map(g => (
            <article key={g.issuer} className="border-t border-terminal-border pt-3">
              <h3>{g.issuer}</h3>
              <p className="my-2 font-mono text-xl">{g.percent === null ? 'No volume coverage' : g.percent.toFixed(1) + '% active'}</p>
              <p>{g.active} active · {g.observed} measured · {g.total} listings</p>
            </article>
          ))}
        </section>
        <section className="terminal-panel space-y-3 p-5">
          <h2>Holder counts by mint · latest 100 observations in 30 days</h2>
          {!history ? <p>Snapshot storage unavailable.</p> : !history.length ?
            <p>No holder counts recorded in this period.</p> :
            history.map((row, i) => <div className="flex flex-wrap justify-between gap-2 text-sm" key={i}>
              <a className="break-all text-terminal-link" href={'/stocks/' + row.mint}>{row.mint}</a>
              <time>{new Date(Number(row.time)).toISOString()}</time>
              <span>{row.holders} holders</span>
            </div>)}
        </section>
        <a className="text-terminal-link" href="/stocks/analytics">Explore stock rankings</a>
      </main>
    </DashboardShell>
  );
}
