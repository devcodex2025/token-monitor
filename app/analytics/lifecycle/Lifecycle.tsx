import { DataIssue, Metrics, percent, utc } from '@/components/AnalyticsView';
import { intervals, matchingPool, tokenLifecycle, type Window } from '@/lib/tokenLifecycle';
import { formatUsd } from '@/lib/tokenDisplay';
import { fetchSolanaPoolOhlcvDay, fetchSolanaPoolOhlcvHour, fetchSolanaTokenPools, resolveCoinGeckoConfig } from '@/lib/coingecko';
import { summarizeTokenObservations } from '@/lib/observationDb';

async function loadPool(mint: string, period: Window, from: number) {
  const pools = await fetchSolanaTokenPools(mint);
  const pool = matchingPool(pools.data, mint, from);
  if (!pool) return null;
  const load = period === '24h' ? fetchSolanaPoolOhlcvHour : fetchSolanaPoolOhlcvDay;
  // Request one extra bucket so the still-open candle never displaces a closed one.
  const result = await load(pool.attributes.address, intervals[period].count + 1, 1, false, mint);
  const rows = result.data?.attributes?.ohlcv_list;
  if (!Array.isArray(rows)) throw new Error('Invalid OHLCV response');
  return { pool: pool.attributes, rows, fetchedAt: result.fetchedAt };
}

export default async function Lifecycle({ mint, period }: { mint: string; period: Window }) {
  const now = Date.now();
  const { count, width } = intervals[period];
  const [market, saved] = await Promise.allSettled([
    loadPool(mint, period, (Math.floor(now / 1000 / width) - count) * width * 1000),
    summarizeTokenObservations(mint, now - count * width * 1000, now, 7200000),
  ]);
  const data = market.status === 'fulfilled' ? market.value : null;
  const history = tokenLifecycle(data?.rows ?? [], period, now);
  const { summary, received, slots, floor, peak } = history;
  const local = saved.status === 'fulfilled' ? saved.value : null;
  const height = (value: number) => peak === floor ? 50 : 4 + 92 * (value - floor!) / (peak! - floor!);
  return (
    <>
      <Metrics items={[
        ['Closed candles', received + ' / ' + count],
        ['Open to close', percent(summary?.change ?? null)],
        ['Close vs high', percent(summary?.belowPeak ?? null)],
        ['Pool volume', formatUsd(summary?.volume)],
      ]} />
      {data ? (
        <section className="terminal-panel space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="break-all text-lg font-semibold">{data.pool.name} · {period === '24h' ? 'Hourly' : 'Daily'} USD prices</h2>
            <a className="text-sm text-terminal-link" href={'https://www.geckoterminal.com/solana/pools/' + data.pool.address}>Inspect pool ↗</a>
          </div>
          <p className="text-xs text-terminal-muted">{utc(history.start * 1000)} – {utc(history.end * 1000)}</p>
          {received > 0 && (
            <figure>
              <div className="flex h-48 gap-1 border-y border-terminal-line bg-terminal-bg/50" aria-hidden="true">
                {slots.map(({ time, candle }) => (
                  <div key={time} className="relative flex-1 hover:bg-terminal-hover" title={utc(time * 1000) + ' · Close ' + formatUsd(candle?.[4])}>
                    {candle ? (
                      <div className={candle[4] >= candle[1] ? 'text-terminal-success' : 'text-rose-400'}>
                        <span className="absolute left-1/2 w-px bg-current" style={{ bottom: height(candle[3]) + '%', height: height(candle[2]) - height(candle[3]) + '%' }} />
                        <span className="absolute inset-x-[15%] min-h-[2px] bg-current" style={{ bottom: height(Math.min(candle[1], candle[4])) + '%', height: Math.abs(height(candle[1]) - height(candle[4])) + '%' }} />
                      </div>
                    ) : <span className="absolute inset-y-0 left-1/2 border-l border-dashed border-terminal-line" />}
                  </div>
                ))}
              </div>
              <figcaption className="mt-2 flex flex-wrap justify-between gap-2 text-xs text-terminal-muted">
                <span>Oldest to newest · <span className="text-terminal-success">Up or flat</span> / <span className="text-rose-400">Down</span> / Dashed gaps</span>
                <span>Observed range {formatUsd(floor)} – {formatUsd(peak)}</span>
              </figcaption>
            </figure>
          )}
          {!summary && <p className="text-sm text-terminal-warning">Missing {count - received} closed intervals. Full-period changes and volume require every candle.</p>}
          <details>
            <summary className="cursor-pointer text-sm text-terminal-link">Inspect intervals</summary>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full whitespace-nowrap text-right font-mono text-xs">
                <thead><tr>{['Start (UTC)', 'Open', 'High', 'Low', 'Close', 'Volume'].map(label =>
                  <th key={label} className="p-2 first:text-left">{label}</th>)}</tr></thead>
                <tbody>{slots.map(({ time, candle }) => (
                  <tr key={time} className="border-t border-terminal-border">
                    <th className="p-2 text-left font-normal">{utc(time * 1000).slice(0, 16)}</th>
                    {candle ? candle.slice(1).map((v, i) => <td key={i} className="p-2">{formatUsd(v)}</td>) :
                      <td colSpan={5} className="p-2 text-terminal-muted">Missing</td>}
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </details>
          <p className="text-xs text-terminal-muted">Among CoinGecko / GeckoTerminal pools, preference goes to those open before this window, then base-token pairs, then higher 24h volume. {resolveCoinGeckoConfig().dataSource} · fetched {utc(data.fetchedAt)}</p>
        </section>
      ) : <DataIssue>{market.status === 'rejected' ? 'Pool history could not be loaded. Run the check again shortly.' : 'No matching pool found. Try another Solana mint.'}</DataIssue>}
      <section className="terminal-panel space-y-2 p-4 text-sm">
        <h2 className="font-semibold">Saved token prices · rolling {period}</h2>
        {local ? (
          <>
            <p>{local.coverage.samples} observations · Largest gap {(local.coverage.largestGapMs / 3600000).toFixed(2)} h · Checked {utc(now)}</p>
            {local.summary ? <p>First to last {formatUsd(local.summary.first.priceUsd)} → {formatUsd(local.summary.last.priceUsd)} ({percent(local.summary.priceChangePct)}) · {local.coverage.sources.join(', ')}</p> :
              <p className="text-terminal-muted">{local.coverage.truncated ? 'Sample limit exceeded. Try a shorter window.' : 'A comparison requires two stored prices and no gaps over two hours, including the edges.'}</p>}
          </>
        ) : <p className="text-terminal-muted">Local observation storage is unavailable. Pool candles load independently.</p>}
        <a className="inline-block text-terminal-link" href={'/tokens/' + mint}>Open token details →</a>
      </section>
    </>
  );
}
