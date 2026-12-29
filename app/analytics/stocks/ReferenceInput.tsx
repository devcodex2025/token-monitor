'use client';

import { useState, type ReactNode } from 'react';
import { referencePairs, session, type Pair } from '@/lib/stockSessions';
import type { StockSeries } from './StockSample';

export default function ReferenceInput({ bars, ticker, symbol, children }: StockSeries & { children: (pairs: Pair[]) => ReactNode }) {
  const [input, setInput] = useState('');
  const [message, setMessage] = useState('');
  const [pairs, setPairs] = useState<Pair[]>([]);
  const available = bars.filter(b => session(b.time - 1).phase === 'Regular');
  const template = ['ticker,utc,usd', ...available.map(b => ticker + ',' + new Date(b.time).toISOString().replace('.000Z','Z') + ',')].join('\n');
  function change(value: string) {
    setInput(value);
    setMessage('');
    setPairs([]);
  }
  function compare() {
    try {
      const result = referencePairs(available, ticker, input);
      setPairs(result.pairs);
      setMessage(result.pairs.length + ' matched · ' + result.rejected + ' unmatched. Only identical regular-session close times qualify.');
    } catch (error) {
      setPairs([]);
      setMessage(error instanceof Error ? error.message : 'Invalid data');
    }
  }
  return (
    <>
      <section className="terminal-panel space-y-3 p-4 text-sm">
        <h2 className="text-lg font-semibold">{symbol} / {ticker} · {available.length} eligible closes</h2>
        <p className="max-w-3xl leading-6 text-terminal-secondary">Supply authorized {ticker} reference prices in USD per token equivalent, adjusted for the share ratio and corporate actions. Confirm the ticker and units before comparing. Input stays in this tab.</p>
        <a download={ticker + '-closes.csv'} className="inline-block text-terminal-link" href={'data:text/csv;charset=utf-8,' + encodeURIComponent(template)}>Download matching UTC times ↓</a>
        <label className="block">Paste CSV with one price per interval. Remove unused rows.
          <textarea aria-label="Reference prices" value={input} maxLength={300000} onChange={e => change(e.target.value)}
            placeholder={template.split('\n').slice(0,3).join('\n')} className="terminal-input mt-2 block w-full font-mono text-xs" rows={4} />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button className="terminal-button-primary" disabled={!input.trim()} onClick={compare}>Match prices</button>
          <button onClick={() => change('')} className="text-terminal-link">Clear</button>
          <span role="status">{message}</span>
        </div>
      </section>
      {children(pairs)}
    </>
  );
}
