'use client';

import { FormEvent, useState } from 'react';
import { formatUsd } from '@/lib/tokenDisplay';
import type { summarizeTokenObservations } from '@/lib/observationDb';

type Report = Awaited<ReturnType<typeof summarizeTokenObservations>> & { generatedAt: number };
const date = (time: number) => new Date(time).toLocaleString();

export default function ObservationReport() {
  const [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function check(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const mint = String(fields.get('mint')).trim();
    const days = Number(fields.get('days'));
    setReport(null);
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/v1/tokens/' + encodeURIComponent(mint) + '/coverage?days=' + days, { cache: 'no-store' });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Coverage check failed');
      setReport(body);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Coverage check failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="terminal-panel space-y-4 p-5">
      <h2 className="text-lg font-semibold text-white">Sampled token prices</h2>
      <p className="text-sm text-terminal-muted">Check observations saved when this server requested token data. A summary requires at least two positive prices and no gap over two hours, including the window edges.</p>
      <form onSubmit={check} className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="min-w-0 flex-1 text-sm">Solana token mint
          <input name="mint" required pattern="[1-9A-HJ-NP-Za-km-z]{32,44}" disabled={busy} className="terminal-input mt-2 w-full font-mono" />
        </label>
        <label className="text-sm">Window
          <select name="days" disabled={busy} className="terminal-input mt-2 block w-full">
            <option value="1">24 hours</option><option value="7">7 days</option><option value="30">30 days</option>
          </select>
        </label>
        <button className="terminal-button-primary p-3" disabled={busy}>{busy ? 'Checking…' : 'Check coverage'}</button>
      </form>
      {error && <p role="alert" className="text-terminal-danger">{error}</p>}
      {report && <div role="status" className="space-y-3 text-sm">
        <p className="break-all font-mono">{report.coverage.mint}</p>
        <p>{date(report.coverage.from)} – {date(report.coverage.to)} · {report.coverage.samples} samples · Largest gap {(report.coverage.largestGapMs / 3600000).toFixed(2)} h</p>
        {report.coverage.complete && report.summary ? (
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ['First price', formatUsd(report.summary.first.priceUsd)],
              ['Last price', formatUsd(report.summary.last.priceUsd)],
              ['Sampled range', formatUsd(report.summary.sampledLowUsd) + ' – ' + formatUsd(report.summary.sampledHighUsd)],
              ['First to last', report.summary.priceChangePct.toFixed(2) + '%'],
            ].map(([label, value]) => <div key={label} className="rounded bg-terminal-bg p-3"><dt className="text-terminal-muted">{label}</dt><dd className="mt-1 font-mono">{value}</dd></div>)}
          </dl>
        ) : <p className="text-terminal-warning">{report.coverage.truncated ? 'Sample limit exceeded. Choose a shorter window.' : 'Insufficient coverage for a price summary.'}</p>}
        <p className="text-terminal-muted">Source · {report.coverage.sources.join(', ') || 'No stored prices'} · Checked {date(report.generatedAt)}
          {report.coverage.firstObservedAt && report.coverage.lastObservedAt ? <> · Observed {date(report.coverage.firstObservedAt)} – {date(report.coverage.lastObservedAt)}</> : null}
        </p>
      </div>}
    </section>
  );
}
