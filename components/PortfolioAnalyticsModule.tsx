'use client';

import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { PreloaderPanel } from '@/components/Preloader';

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
  const { status, data: session } = useSession();
  const userId = session?.user?.id;
  const [loadedUser, setLoadedUser] = useState<string | undefined>();
  const [analytics, setAnalytics] = useState<Record<string, unknown> | null>(null);
  const [snapshots, setSnapshots] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setAnalytics(null); setSnapshots([]); setLoadedUser(undefined);
    const controller = new AbortController();
    if (status !== 'authenticated' || !userId) {
      setLoading(status === 'loading');
      return () => controller.abort();
    }
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const portfolioResponse = await fetch('/api/demo-portfolios', {
          cache: 'no-store', signal: controller.signal,
        });
        const portfolioPayload = await portfolioResponse.json();
        if (!portfolioResponse.ok) throw new Error(portfolioPayload.error || 'Unable to load portfolio');
        const portfolio = (portfolioPayload.portfolios || []).find(
          (item: { portfolioType: 'stocks' | 'crypto' }) =>
            item.portfolioType === type
        ) as { id: string } | undefined;
        if (!portfolio) throw new Error('Initialize the demo portfolio before viewing analytics');
        const analyticsResponse = await fetch(`/api/demo-portfolios/${portfolio.id}/analytics`, { cache: 'no-store', signal: controller.signal });
        const analyticsPayload = await analyticsResponse.json();
        if (!analyticsResponse.ok) throw new Error(analyticsPayload.error || 'Unable to load analytics');
        // The analytics request saves the latest complete valuation.
        const historyResponse = await fetch(`/api/demo-portfolios/${portfolio.id}/history?limit=200`, { cache: 'no-store', signal: controller.signal });
        const historyPayload = await historyResponse.json();
        if (!historyResponse.ok) throw new Error(historyPayload.error || 'Unable to load history');
        if (controller.signal.aborted) return;
        setAnalytics(analyticsPayload);
        setSnapshots((historyPayload.snapshots || []).reverse());
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Unable to load analytics');
      } finally {
        if (!controller.signal.aborted) { setLoadedUser(userId); setLoading(false); }
      }
    };
    void load();
    return () => controller.abort();
  }, [status, userId, type]);

  if (status === 'authenticated' && !userId) {
    return <main className="min-h-screen p-4 md:p-6"><p role="alert" className="rounded-md border border-terminal-border bg-terminal-panel p-4 text-sm text-terminal-secondary">Your session is missing an account ID. Sign out and sign in again to access your demo portfolio.</p></main>;
  }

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
    <div className="min-w-0 border-b border-terminal-border py-3">
      <div className="text-[10px] uppercase text-terminal-muted">{label}</div>
      <div className="mt-1 text-base font-semibold tabular-nums text-white">{value === null || value === undefined ? 'N/A' : String(value)}</div>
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
          <Link href={`/portfolios/${type}/history`} className="text-xs text-terminal-link">
            Trade History
          </Link>
        </header>
        {error && <div role="alert" className="rounded-md border border-[#713842] bg-[#24151a] p-3 text-sm text-[#f4a6a6]">{error}</div>}
        {loading || (status === 'authenticated' && loadedUser !== userId) ? (
          <PreloaderPanel
            state="solving"
            title="Loading portfolio analytics"
            subtitle="Computing PnL, win rate, and historical valuation curve..."
            variant="metrics"
            rows={4}
          />
        ) : analytics ? (
          <>
            <section aria-label="Portfolio analytics" className="grid grid-cols-2 gap-x-5 sm:grid-cols-3 xl:grid-cols-4">
              {metric('Portfolio value', cents(analytics.portfolioValueCents))}
              {metric('Initial capital', cents(analytics.initialCapitalCents))}
              {metric('Cash', cents(analytics.cashBalanceCents))}
              {metric('Realized PnL', cents(analytics.realizedPnlCents))}
              {metric('Unrealized PnL', cents(analytics.unrealizedPnlCents))}
              {metric(
                'Total return',
                analytics.totalReturnPct == null
                  ? 'N/A'
                  : `${Number(analytics.totalReturnPct).toFixed(2)}%`
              )}
              {metric('Win rate', analytics.winRate == null ? 'N/A' : `${Number(analytics.winRate).toFixed(2)}%`)}
              {metric('Total fees', cents(analytics.totalFeesCents))}
              {metric('Active positions', analytics.activePositionCount)}
              {metric('Closed trades', analytics.completedTradeCount)}
              {metric('Best realized trade', cents(analytics.bestTradeCents))}
              {metric('Worst realized trade', cents(analytics.worstTradeCents))}
              {metric('Profit factor', analytics.profitFactor == null ? 'N/A' : Number(analytics.profitFactor).toFixed(2))}
              {metric('Average hold per sale', analytics.averageHoldingPeriodMinutes == null ? 'N/A' : Number(analytics.averageHoldingPeriodMinutes).toFixed(2) + ' min')}
              {metric('24h change', analytics.dailyPortfolioChangePct == null ? 'N/A' : Number(analytics.dailyPortfolioChangePct).toFixed(2) + '%')}
              {metric('Sampled drawdown · 24h', analytics.maximumDrawdownPct == null ? 'N/A' : `${Number(analytics.maximumDrawdownPct).toFixed(2)}%`)}
              {metric('Daily volatility · 7d', analytics.volatilityPct == null ? 'N/A' : `${Number(analytics.volatilityPct).toFixed(2)}%`)}
            </section>
            <div className="space-y-2 text-sm text-terminal-secondary">
              <p>{String(analytics.dataSource)} · Checked {new Date(Number(analytics.observedAt)).toLocaleString()}
                {analytics.oldestQuoteAt != null && <> · Oldest quote {new Date(Number(analytics.oldestQuoteAt)).toLocaleString()}</>}
              </p>
              {Boolean(analytics.valuationIncomplete) && <p role="alert">Some prices are stale or unavailable. No valuation snapshot was saved.</p>}
              <p>Each sale counts once, including break-even sales. Holding time uses the quantity-weighted average entry time. Profit factor requires a realized loss.</p>
              <p>Daily marks require a saved valuation within the previous hour of each target time. Daily volatility needs eight marks. Drawdown requires samples no more than two hours apart.</p>
            </div>
            <section className="rounded-lg border border-terminal-border bg-terminal-panel p-5">
              <h2 className="font-semibold text-white">Portfolio equity curve</h2>
              {snapshots.length < 2 ? (
                <div className="mt-4 flex h-56 items-center justify-center rounded-md border border-terminal-border bg-terminal-side text-sm text-terminal-muted">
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
                    stroke="rgb(var(--tm-accent))"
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
