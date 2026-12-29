'use client';

import { Metrics, percent, utc } from '@/components/AnalyticsView';
import { session } from '@/lib/stockSessions';
import ReferenceInput from '../ReferenceInput';
import type { StockSeries } from '../StockSample';

export default function Divergence(series: StockSeries) {
  return <ReferenceInput {...series}>{pairs => {
    const latest = pairs.at(-1);
    const refs = new Map(pairs.map(pair => [pair.time, pair]));
    const rows = pairs.length ? pairs : series.bars.filter(b => session(b.time - 1).phase === 'Regular');
    return (
      <>
        <Metrics items={[
          ['Pairs', pairs.length], ['Last matched token', latest ? '$' + latest.price.toFixed(4) : 'N/A'],
          ['Reference USD', latest ? '$' + latest.reference.toFixed(4) : 'N/A'], ['Premium / discount', percent(latest?.gap ?? null)],
        ]} />
        <section className="terminal-panel overflow-x-auto">
          <table className="w-full whitespace-nowrap text-right text-sm">
            <caption className="p-4 text-left">{pairs.length ? 'Matched closes' : 'Eligible token closes · awaiting equity prices'}</caption>
            <thead className="text-terminal-muted"><tr>{['Interval end','Token USD','Equity USD','Gap'].map(h => <th className="p-3 first:text-left" key={h}>{h}</th>)}</tr></thead>
            <tbody>{[...rows].reverse().map(row => (
              <tr className="border-t border-terminal-border font-mono" key={row.time}>
                <td className="p-3 text-left">{utc(row.time)}</td><td className="p-3">{row.price.toFixed(4)}</td>
                <td className="p-3">{refs.get(row.time)?.reference.toFixed(4) ?? '—'}</td>
                <td className="p-3">{percent(refs.get(row.time)?.gap ?? null)}</td>
              </tr>
            ))}</tbody>
          </table>
        </section>
      </>
    );
  }}</ReferenceInput>;
}
