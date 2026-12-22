'use client';

import { useEffect, useState } from 'react';
import { label, points, utc, usd, type Signal } from '@/lib/signalReport';

export function SignalCard({ row, asOf, full = false }: { row: Signal; asOf: number; full?: boolean }) {
  const [copy, setCopy] = useState('Copy link');
  const path = `/reports/${row.id}?at=${asOf}`;
  const samples = points(row, asOf);
  const max = Math.max(0.01, ...samples.map(s => Math.abs(s.change ?? 0)));
  return <article className="terminal-panel min-w-0 space-y-4 p-4 sm:p-5">
    <header className="flex flex-wrap items-center justify-between gap-2 text-xs">
      <span className={row.stage === 'strict' ? 'text-terminal-accent' : 'text-terminal-warning'}>
        {row.stage === 'strict' ? 'Strict · 4/4' : 'Watch Closely · 3/4'} · {row.score}/100
      </span>
      <time className="text-terminal-muted">{utc(row.observed_at)}</time>
    </header>
    <div>
      <h2 className="break-all text-xl font-semibold"><a href={path}>{row.symbol}</a></h2>
      <a className="break-all font-mono text-xs text-terminal-link" href={'/tokens/' + row.mint}>{row.mint}</a>
    </div>
    <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
      {[['Entry price', usd(row.price_usd)], ['24h volume', usd(row.volume_24h_usd)], ['Pool reserve', usd(row.reserve_usd)]].map(([key, value]) =>
        <div key={key}><dt className="text-xs text-terminal-muted">{key}</dt><dd className="break-all font-mono">{value}</dd></div>)}
    </dl>
    <figure>
      <figcaption className="mb-2 text-xs text-terminal-muted">Price change from entry · 4h {samples[2].text} · 7d {samples[5].text}</figcaption>
      <div className="grid grid-cols-6 border-y border-terminal-border bg-terminal-bg/60 py-2 text-center text-[10px] sm:text-xs">
        {samples.map(({ hours, change, text }) => <div key={hours} className="min-w-0">
          <div className="relative h-16">
            <div className="absolute inset-x-0 top-1/2 border-t border-terminal-line" />
            {change !== null && <div className={'absolute left-1/4 w-1/2 rounded-sm ' + (change < 0 ? 'bg-rose-400' : 'bg-terminal-accent')}
              style={{ [change < 0 ? 'top' : 'bottom']: '50%', height: Math.max(2, 30 * Math.abs(change) / max) }} />}
          </div>
          <div className="text-terminal-muted">{label(hours)}</div>
          <div className="break-words tabular-nums">{text}</div>
        </div>)}
      </div>
    </figure>
    {full && <>
      <a href={'https://www.geckoterminal.com/solana/pools/' + row.pool} className="block break-all font-mono text-xs text-terminal-link">Pool · {row.pool} ↗</a>
      <div className="text-xs tabular-nums">
        <div className="hidden grid-cols-6 gap-2 py-2 font-semibold md:grid">
          {['Window','Observed UTC','Price','24h volume','Reserve','Change'].map(h => <span key={h}>{h}</span>)}
        </div>
        {samples.map(({ hours, sample, text }) => <div key={hours} className="grid grid-cols-2 gap-2 border-t border-terminal-line py-3 md:grid-cols-6">
          <span className="font-semibold">{label(hours)}</span>
          <time className="text-right text-terminal-muted md:text-left">{sample ? utc(sample.observed_at) : '—'}</time>
          {[['Price', usd(sample?.price_usd ?? null)], ['24h volume', usd(sample?.volume_24h_usd ?? null)],
            ['Reserve', usd(sample?.reserve_usd ?? null)], ['Change', text]].map(([key, value]) =>
            <div className="break-words" key={key}><span className="mr-2 text-terminal-muted md:sr-only">{key}</span>{value}</div>)}
        </div>)}
      </div>
      <p className="text-xs leading-5 text-terminal-muted">As of {utc(asOf)}. Each bar compares a sampled pool price with entry. Observations must arrive within 15 minutes after each target. Missing bars have no confirmed price. Reserve represents pool liquidity in USD. Scores use buyer breadth, volume acceleration and 6h drift. These observations do not establish performance.</p>
    </>}
    <footer className="flex flex-wrap items-center gap-3 text-xs text-terminal-link">
      {!full && <a href={path} className="terminal-button-secondary px-3 py-2">Full report</a>}
      <button onClick={async () => {
        try { await navigator.clipboard.writeText(location.origin + path); setCopy('Link copied'); }
        catch { setCopy('Copy failed'); }
      }}>{copy}</button>
      <a href={'/api/reports?format=csv&id=' + row.id + '&at=' + asOf}>CSV</a>
      <span className="text-terminal-muted">{row.source} · {row.rules}</span>
    </footer>
  </article>;
}

type Result = { rows: Signal[]; counts: Record<string, number>; asOf: number };
export default function SignalHistory() {
  const [stage, setStage] = useState('all');
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setError(false);
    setResult(null);
    fetch('/api/reports?stage=' + stage, { signal: controller.signal, cache: 'no-store' })
      .then(async res => {
        if (!res.ok) throw new Error();
        const payload = await res.json();
        if (!controller.signal.aborted) setResult(payload);
      }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [stage]);
  return <section className="space-y-4" aria-label="Signal history">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-semibold">Signal history</h2>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {['all','strict','expanded'].map(key => <button key={key} aria-pressed={stage === key}
          className={'rounded px-3 py-2 capitalize ' + (stage === key ? 'bg-terminal-tint text-terminal-accent' : 'text-terminal-muted')}
          onClick={() => setStage(key)}>{key} {result?.counts[key]}</button>)}
        {result && result.rows.length > 0 && <a className="text-terminal-link" href={`/api/reports?stage=${stage}&at=${result.asOf}&format=csv`}>Export shown CSV</a>}
      </div>
    </div>
    <p className="text-xs leading-5 text-terminal-muted">Latest 50 pool observations · Strict passes all four checks. Expanded passes three with complete inputs. One entry per pool per 15-minute interval. Shared links preserve the displayed cutoff.</p>
    {error ? <p role="alert" className="text-terminal-warning">Signal history storage unavailable.</p> :
      !result ? <p role="status">Loading history…</p> :
      !result.rows.length ? <p>No signals recorded for this filter.</p> :
      <div className="grid gap-4 xl:grid-cols-2">{result.rows.map(row => <SignalCard row={row} asOf={result.asOf} key={row.id} />)}</div>}
  </section>;
}
