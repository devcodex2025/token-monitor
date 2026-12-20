'use client';

import AssetLogo from '@/components/AssetLogo';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { PreloaderPanel } from '@/components/Preloader';
import type { MarketEvent } from '@/lib/marketEvents';

interface EventsResponse {
  data: MarketEvent[];
  meta: {
    generatedAt: number;
    dataSource: string;
    scannedPools: number;
    evaluatedPools: number;
  };
  coverage: {
    historical: boolean;
  };
}

const severityStyles = {
  info: 'border-terminal-success/40 bg-terminal-success/10 text-terminal-success',
  watch: 'border-amber-400/40 bg-amber-400/10 text-amber-300',
  risk: 'border-terminal-danger/40 bg-terminal-danger/10 text-terminal-danger',
};

export default function MarketEventsPage() {
  const [result, setResult] = useState<EventsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/v1/analytics/events')
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || 'Failed to load market events.');
        setResult(payload as EventsResponse);
      })
      .catch((cause) => {
        setError(cause instanceof Error ? cause.message : 'Failed to load market events.');
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <DashboardShell title="Market Events">
      <main className="min-h-screen p-4 md:p-6">
        <div className="mx-auto max-w-[1500px] space-y-5">
          <header className="terminal-panel p-5">
            <p className="text-xs uppercase tracking-wider text-terminal-success">
              Analytics / Events
            </p>
            <h1 className="mt-1 text-2xl font-bold text-white">Solana market events</h1>
            <p className="mt-2 text-sm text-terminal-muted">
              Each event describes a Solana pool that met a rule in the latest sample.
              Review <a href="/guides/buying-pressure" className="text-terminal-link">how buying pressure is measured</a> before
              comparing pools. This feed does not predict future performance.
            </p>
          </header>

          {error && (
            <div role="alert" className="rounded-lg border border-terminal-danger/40 bg-terminal-danger/10 p-4 text-sm text-terminal-danger">
              {error}
            </div>
          )}

          {loading && (
            <PreloaderPanel
              state="working"
              title="Evaluating the current pool sample"
              subtitle="Scanning accumulation signals, volume acceleration, and price extension rules..."
              variant="table"
              rows={5}
            />
          )}

          {!loading && result && (
            <>
              {result.data.length === 0 ? (
                <div className="terminal-panel p-10 text-center text-sm text-terminal-muted">
                  No configured market events were detected in this sample.
                </div>
              ) : (
                <section className="terminal-panel overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left text-sm">
                    <thead className="border-b border-terminal-border text-[11px] uppercase tracking-wider text-terminal-muted">
                      <tr>
                        <th scope="col" className="p-3">Severity / Event</th>
                        <th scope="col" className="p-3">Token</th>
                        <th scope="col" className="p-3">Observation</th>
                        <th scope="col" className="p-3">Score</th>
                        <th scope="col" className="p-3">Observed at</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.data.map((event) => (
                        <tr key={event.id} className="border-b border-terminal-border/50">
                          <td className="p-3">
                            <span className={`rounded border px-2 py-1 text-[10px] uppercase ${severityStyles[event.severity]}`}>
                              {event.severity} · {event.type.replaceAll('_', ' ')}
                            </span>
                          </td>
                          <td className="p-3">
                            <Link
                              href={`/tokens/${event.tokenAddress}`}
                              className="font-semibold text-terminal-success hover:underline"
                            >
                              <AssetLogo src={event.tokenImage} symbol={event.tokenSymbol}/> {event.tokenSymbol}
                            </Link>
                          </td>
                          <td className="max-w-xl p-3 text-terminal-muted">
                            {event.description}
                          </td>
                          <td className="p-3 font-mono">{event.accumulationScore}/100</td>
                          <td className="p-3 text-xs text-terminal-muted">
                            {new Date(event.observedAt).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              )}
              <footer className="flex flex-wrap justify-between gap-2 text-xs text-terminal-muted">
                <span>
                  Source: {result.meta.dataSource} · {result.meta.evaluatedPools} candidates evaluated
                </span>
                <span>
                  Sample time: {new Date(result.meta.generatedAt).toLocaleString()} · Historical archive: unavailable
                </span>
                <span>Market &amp; Onchain Data powered by CoinGecko API</span>
              </footer>
            </>
          )}
        </div>
      </main>
    </DashboardShell>
  );
}
