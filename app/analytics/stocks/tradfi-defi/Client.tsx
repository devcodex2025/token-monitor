'use client';

import { Metrics, percent, utc } from '@/components/AnalyticsView';
import { stockReturns } from '@/lib/stockReturns';
import { session } from '@/lib/stockSessions';
import ReferenceInput from '../ReferenceInput';
import type { StockSeries } from '../StockSample';

export default function Comparison(series: StockSeries) {
  const eligible = series.bars.filter(b => session(b.time - 1).phase === 'Regular');
  return <ReferenceInput {...series}>{pairs => {
    const { total, intervals } = stockReturns(pairs);
    return (
      <>
        <Metrics items={[
          ['Matched closes', pairs.length], ['Token return', percent(total?.token ?? null)],
          ['Equity return', percent(total?.equity ?? null)], ['Token − equity', total ? total.spread.toFixed(2) + ' pp' : 'N/A'],
        ]} />
        <section className="terminal-panel space-y-3 p-4 text-sm">
          {total ? (
            <>
              <h2 className="font-semibold">Full interval · {utc(total.from)} – {utc(total.to)}</h2>
              <p className="text-terminal-secondary">Each row compares successive matched closes. Durations can vary and may span market closures. Differences are in percentage points.</p>
              <div className="overflow-x-auto">
                <table className="w-full whitespace-nowrap text-right">
                  <thead className="text-terminal-muted"><tr>
                    {['Start', 'End', series.symbol, series.ticker, 'Difference'].map(h => <th key={h} className="p-3 first:text-left">{h}</th>)}
                  </tr></thead>
                  <tbody>{intervals.reverse().map(i => (
                    <tr key={i.to} className="border-t border-terminal-border font-mono">
                      <td className="p-3 text-left">{utc(i.from)}</td><td className="p-3">{utc(i.to)}</td>
                      <td className="p-3">{percent(i.token)}</td><td className="p-3">{percent(i.equity)}</td>
                      <td className="p-3">{i.spread.toFixed(2)} pp</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </>
          ) : (
            <>
              <h2 className="font-semibold">Choose at least two matching closes</h2>
              <p>Use any two or more times in the downloaded template. Only paired endpoints enter both returns.</p>
              <details>
                <summary className="cursor-pointer text-terminal-link">Available token prices · {eligible.length}</summary>
                {eligible.map(b => <div className="flex flex-wrap justify-between border-b border-terminal-border py-2 font-mono" key={b.time}>
                  <time>{utc(b.time)}</time><span>${b.price.toFixed(4)}</span>
                </div>)}
              </details>
            </>
          )}
        </section>
      </>
    );
  }}</ReferenceInput>;
}
