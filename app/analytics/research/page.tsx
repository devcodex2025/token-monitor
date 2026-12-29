import { AnalyticsView, DataIssue, Metrics, percent, utc } from '@/components/AnalyticsView';
import { getAccumulationRadarData } from '@/lib/accumulationRadar';
import { research } from '@/lib/research';
import { formatUsd } from '@/lib/tokenDisplay';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Research reports | Token Monitor', robots: { index: false, follow: true } };

async function Report() {
  const sample = await getAccumulationRadarData().catch(() => null);
  if (!sample) return <DataIssue>Radar sample unavailable. <a href="/analytics/research" className="text-terminal-link">Retry</a></DataIssue>;
  const { meta } = sample;
  const { items, measured, flow, changes, median } = research(sample.candidates);
  const leader = measured[0];
  return (
    <>
      <Metrics items={[
        ['Pools scanned', meta.scannedPools], ['Eligible', meta.corridorPools],
        ['Evaluated', items.length], ['Strict passes', meta.passedCount],
      ]} />
      <section className="terminal-panel space-y-3 p-5 text-sm leading-6">
        <h2 className="text-lg font-semibold">Solana pool activity · {utc(meta.observedAt)}</h2>
        {Date.now() >= meta.cacheExpiresAt && <p className="text-terminal-warning">Cached sample. Its refresh interval has elapsed.</p>}
        {!items.length && <p>No pools were evaluated. Check the next sample.</p>}
        {changes > 0 && <p>Median six-hour price change was <strong>{percent(median)}</strong> across {changes} pools with price data.</p>}
        {flow.length > 0 && <p>Buys outnumbered sells in <strong>{flow.filter(i => i.flow! > 0).length} of {flow.length}</strong> pools reporting hourly transaction counts.</p>}
        {leader && <p><a className="text-terminal-link" href={leader.row.geckoTerminalUrl}>{leader.row.poolName}</a> recorded the highest 24h volume ({formatUsd(leader.volume)}) among {measured.length} reporting pools.</p>}
        {!!items.length && !flow.length && !changes && !leader && <p>Activity inputs are missing for all evaluated pools.</p>}
      </section>
      {!!items.length && <section className="terminal-panel overflow-x-auto">
        <table className="w-full min-w-[680px] text-right text-sm">
          <caption className="p-4 text-left font-semibold">Evidence by pool</caption>
          <thead className="text-xs text-terminal-muted"><tr>
            {['Pool', '24h volume', '6h change', 'Buys − sells · 1h', 'Liquidity', 'Checks'].map(h => <th key={h} className="p-3 first:text-left">{h}</th>)}
          </tr></thead>
          <tbody>{items.map(({ row, volume, drift, flow }) => (
            <tr key={row.poolAddress} className="border-t border-terminal-border font-mono">
              <td className="p-3 text-left"><a href={row.geckoTerminalUrl} className="text-terminal-link">{row.poolName} ↗</a>
                <a className="block text-xs text-terminal-muted" href={'/analytics/lifecycle?mint=' + row.tokenAddress}>Token lifecycle</a></td>
              <td className="p-3">{formatUsd(volume)}</td><td className="p-3">{percent(drift)}</td>
              <td className="p-3">{flow ?? 'N/A'}</td><td className="p-3">{formatUsd(row.metrics.reserveInUsd)}</td>
              <td className="p-3">{row.passedCount}/4</td>
            </tr>
          ))}</tbody>
        </table>
      </section>}
      <footer className="space-y-2 text-xs leading-5 text-terminal-muted">
        <p>{meta.dataSource} · oldest input {utc(meta.observedAt)} · compiled {utc(meta.generatedAt)}</p>
        <p>Early Radar selects up to ten new or trending pools with {formatUsd(meta.minLiquidityUsd)}–{formatUsd(meta.maxLiquidityUsd)} liquidity, prioritizing six-hour price range and buy pressure. Missing metrics are excluded independently. The sample is selective and cannot establish market-wide performance.</p>
        <a className="text-terminal-link" href="/reports">Explore stored signals and observations →</a>
      </footer>
    </>
  );
}

export default function Page() {
  return <AnalyticsView title="Research reports" description="Review liquidity, trading activity and price changes in the latest Early Radar sample."><Report /></AnalyticsView>;
}
