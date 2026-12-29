import { Metrics, percent, utc } from '@/components/AnalyticsView';
import { afterHours } from '@/lib/afterHours';
import { formatUsd } from '@/lib/tokenDisplay';
import type { StockSeries } from '../StockSample';

export default function AfterHours({ bars, symbol }: StockSeries) {
  const { windows, counts } = afterHours(bars);
  return (
    <>
      <Metrics items={[
        ['Regular intervals',counts.Regular], ['Before open',counts['Before open']],
        ['After close',counts['After close']], ['Holiday / weekend',counts.Closed],
      ]} />
      {counts.Unknown > 0 && <p>Outside calendar coverage · {counts.Unknown} intervals excluded</p>}
      <section className="terminal-panel p-4">
        <h2 className="font-semibold">{symbol} · close to next open</h2>
        <p className="my-3 text-sm text-terminal-muted">Each boundary uses the traded 15-minute candle ending at that time. Changes require both endpoints. Volume covers observed intervals after the close through the next open.</p>
        {!windows.length ? <p>No complete session window in the sampled time range.</p> :
          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-right text-sm">
              <thead className="text-terminal-muted"><tr>
                {['Core close', 'Next open', 'Token change', 'Traded intervals', 'Observed volume'].map(label =>
                  <th key={label} className="p-3 first:text-left">{label}</th>)}
              </tr></thead>
              <tbody>{windows.reverse().map(w => (
                <tr key={w.close} className="border-t border-terminal-border font-mono">
                  <td className="p-3 text-left">{utc(w.close)}<div className="text-terminal-muted">{formatUsd(w.first)}</div></td>
                  <td className="p-3">{utc(w.open)}<div className="text-terminal-muted">{formatUsd(w.last)}</div></td>
                  <td className="p-3">{percent(w.change)}</td>
                  <td className="p-3">{w.count}/{w.expected}</td>
                  <td className="p-3">{formatUsd(w.volume)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>}
      </section>
    </>
  );
}
