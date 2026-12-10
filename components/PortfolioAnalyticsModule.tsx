'use client';

import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import Link from 'next/link';

function cents(value: unknown): string {
  if (value === null || value === undefined) return 'N/A';
  try {
    const amount = BigInt(String(value));
    const negative = amount < 0n;
    const absolute = negative ? -amount : amount;
    return `${negative ? '-' : ''}$${(absolute / 100n).toString()}.${(absolute % 100n).toString().padStart(2, '0')}`;
  } catch {
    return 'N/A';
  }
}

export default function PortfolioAnalyticsModule({
  type,
}: {
  type: 'stocks' | 'crypto';
}) {
  const { status } = useSession();
  const [analytics, setAnalytics] = useState<Record<string, unknown> | null>(null);
  const [snapshots, setSnapshots] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (status !== 'authenticated') {
      setLoading(status === 'loading');
      return;
    }
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const portfolioResponse = await fetch('/api/demo-portfolios', {
          cache: 'no-store',
        });
        const portfolioPayload = await portfolioResponse.json();
        if (!portfolioResponse.ok) throw new Error(portfolioPayload.error || 'Unable to load portfolio');
        const portfolio = (portfolioPayload.portfolios || []).find(
          (item: { portfolioType: 'stocks' | 'crypto' }) =>
            item.portfolioType === type
        ) as { id: string } | undefined;
        if (!portfolio) throw new Error('Initialize the demo portfolio before viewing analytics');
        const [analyticsResponse, historyResponse] = await Promise.all([
          fetch(`/api/demo-portfolios/${portfolio.id}/analytics`, {
            cache: 'no-store',
          }),
          fetch(`/api/demo-portfolios/${portfolio.id}/history?limit=200`, {
            cache: 'no-store',
          }),
        ]);
        const [analyticsPayload, historyPayload] = await Promise.all([
          analyticsResponse.json(),
          historyResponse.json(),
        ]);
        if (!analyticsResponse.ok) throw new Error(analyticsPayload.error || 'Unable to load analytics');
        if (!historyResponse.ok) throw new Error(historyPayload.error || 'Unable to load history');
        setAnalytics(analyticsPayload);
        setSnapshots((historyPayload.snapshots || []).reverse());
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load analytics');
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [status, type]);

  if (status === 'unauthenticated') {
    return (
      <main className="min-h-screen p-4 md:p-6">
        <div className="rounded-lg border border-[#503f20] bg-[#18150e] p-8 text-center text-sm text-[#b2a98f]">
          Sign in to access private portfolio analytics.
        </div>
      </main>
    );
  }

  const metric = (label: string, value: unknown) => (
    <div className="rounded-lg border border-[#1b2b3f] bg-[#101827] p-4">
      <div className="text-[10px] uppercase text-[#718096]">{label}</div>
      <div className="mt-2 font-mono text-lg font-bold text-white">{value === null || value === undefined ? 'N/A' : String(value)}</div>
    </div>
  );

  const chartPoints = snapshots
    .map((snapshot, index) => {
      const value = Number(BigInt(String(snapshot.portfolioValueCents || '0'))) / 100;
      const max = Math.max(
        1,
        ...snapshots.map((item) =>
          Number(BigInt(String(item.portfolioValueCents || '0'))) / 100
        )
      );
      const min = Math.min(
        ...snapshots.map((item) =>
          Number(BigInt(String(item.portfolioValueCents || '0'))) / 100
        )
      );
      const width = 800;
      const height = 220;
      const x =
        snapshots.length <= 1
          ? width / 2
          : (index / (snapshots.length - 1)) * width;
      const y =
        max === min
          ? height / 2
          : height - ((value - min) / (max - min)) * height;
      return `${x},${y}`;
    })
    .join(' ');

  return (
    <main className="min-h-screen p-4 md:p-6">
      <div className="mx-auto max-w-[1500px] space-y-5">
        <header className="flex items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#e1bf67]">DEMO / PAPER TRADING</p>
            <h1 className="mt-1 text-2xl font-bold text-white">
              {type === 'stocks' ? 'Stock' : 'Crypto'} Portfolio Analytics
            </h1>
          </div>
          <Link href={`/portfolios/${type}/history`} className="text-xs text-[#69aefa]">
            Trade History
          </Link>
        </header>
        {error && <div role="alert" className="rounded-md border border-[#713842] bg-[#24151a] p-3 text-sm text-[#f4a6a6]">{error}</div>}
        {loading ? (
          <div className="rounded-lg border border-[#1b2b3f] bg-[#101827] p-10 text-center text-sm text-[#718096]">Loading analytics…</div>
        ) : analytics ? (
          <>
            <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {metric('Portfolio value', cents(analytics.portfolioValueCents))}
              {metric('Initial capital', cents(analytics.initialCapitalCents))}
              {metric('Cash', cents(analytics.cashBalanceCents))}
              {metric('Realized PnL', cents(analytics.realizedPnlCents))}
              {metric('Unrealized PnL', cents(analytics.unrealizedPnlCents))}
              {metric(
                'Total return',
                analytics.totalReturnPct === null
                  ? 'N/A'
                  : `${Number(analytics.totalReturnPct).toFixed(2)}%`
              )}
              {metric('Win rate', analytics.winRate === null ? 'N/A' : `${Number(analytics.winRate).toFixed(2)}%`)}
              {metric('Total fees', cents(analytics.totalFeesCents))}
              {metric('Active positions', String(analytics.activePositionCount))}
              {metric('Closed trades', String(analytics.completedTradeCount))}
              {metric('Maximum drawdown', analytics.maximumDrawdownPct === null ? 'N/A' : `${Number(analytics.maximumDrawdownPct).toFixed(2)}%`)}
              {metric('Volatility', analytics.volatilityPct === null ? 'N/A' : `${Number(analytics.volatilityPct).toFixed(2)}%`)}
            </section>
            <section className="rounded-lg border border-[#1b2b3f] bg-[#101827] p-5">
              <h2 className="font-semibold text-white">Portfolio equity curve</h2>
              {snapshots.length < 2 ? (
                <div className="mt-4 flex h-56 items-center justify-center rounded-md border border-[#1b2b3f] bg-[#0a101a] text-sm text-[#718096]">
                  No two valuation snapshots are available yet.
                </div>
              ) : (
                <svg
                  viewBox="0 0 800 220"
                  className="mt-4 h-56 w-full"
                  role="img"
                  aria-label="Portfolio equity curve"
                >
                  <polyline
                    fill="none"
                    stroke="#59a7ff"
                    strokeWidth="3"
                    points={chartPoints}
                  />
                </svg>
              )}
            </section>
          </>
        ) : null}
      </div>
    </main>
  );
}
