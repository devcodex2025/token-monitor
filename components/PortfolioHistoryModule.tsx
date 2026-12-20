'use client';

import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { PreloaderPanel } from '@/components/Preloader';

interface PortfolioTrade {
  id: string;
  assetName: string;
  assetSymbol: string;
  side: 'buy' | 'sell';
  orderType: 'market' | 'limit' | 'stop_loss' | 'take_profit';
  quantityUnits: string;
  executionPriceCents: string | null;
  executionPriceUsd?: string;
  grossValueCents: string;
  tradingFeeCents: string;
  netValueCents: string;
  realizedPnlCents: string | null;
  dataSource: string;
  executedAt: number;
}

function cents(value: string | null): string {
  if (value === null) return 'N/A';
  try {
    const centsValue = BigInt(value);
    const negative = centsValue < 0n;
    const absolute = negative ? -centsValue : centsValue;
    return `${negative ? '-' : ''}$${(absolute / 100n).toString()}.${(absolute % 100n).toString().padStart(2, '0')}`;
  } catch {
    return 'N/A';
  }
}

function quantity(value: string): string {
  try {
    const units = BigInt(value);
    const scale = 100_000_000n;
    const whole = units / scale;
    const fraction = (units % scale).toString().padStart(8, '0').replace(/0+$/, '');
    return fraction ? `${whole}.${fraction}` : whole.toString();
  } catch {
    return '0';
  }
}

export default function PortfolioHistoryModule({
  type,
}: {
  type: 'stocks' | 'crypto';
}) {
  const { status } = useSession();
  const [portfolioId, setPortfolioId] = useState<string | null>(null);
  const [trades, setTrades] = useState<PortfolioTrade[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [side, setSide] = useState<'all' | 'buy' | 'sell'>('all');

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
        if (!portfolio) throw new Error('Initialize the demo portfolio before viewing history');
        setPortfolioId(portfolio.id);
        const sideParam = side === 'all' ? '' : `&side=${side}`;
        const tradesResponse = await fetch(
          `/api/demo-portfolios/${portfolio.id}/trades?limit=200${sideParam}`,
          { cache: 'no-store' }
        );
        const tradesPayload = await tradesResponse.json();
        if (!tradesResponse.ok) throw new Error(tradesPayload.error || 'Unable to load trade history');
        setTrades(tradesPayload.trades || []);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load trade history');
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [status, type, side]);

  if (status === 'unauthenticated') {
    return (
      <main className="min-h-screen p-4 md:p-6">
        <div className="rounded-lg border border-[#503f20] bg-[#18150e] p-8 text-center text-sm text-[#b2a98f]">
          Sign in to access private portfolio history.
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen p-4 md:p-6">
      <div className="mx-auto max-w-[1500px] space-y-5">
        <header className="flex items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#e1bf67]">DEMO / PAPER TRADING</p>
            <h1 className="mt-1 text-2xl font-bold text-white">
              {type === 'stocks' ? 'Stock' : 'Crypto'} Trade History
            </h1>
          </div>
          {portfolioId && (
            <a
              href={`/api/demo-portfolios/${portfolioId}/export`}
              className="rounded-md border border-terminal-line px-3 py-2 text-xs text-terminal-link"
            >
              Export CSV
            </a>
          )}
        </header>
        <div className="flex gap-2">
          {(['all', 'buy', 'sell'] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setSide(item)}
              className={`rounded-md border px-3 py-2 text-xs ${side === item ? 'border-[#2d73c7] bg-terminal-tint text-terminal-link' : 'border-terminal-line text-[#91a0b3]'}`}
            >
              {item === 'all' ? 'All trades' : item === 'buy' ? 'Buys' : 'Sells'}
            </button>
          ))}
          <Link href={`/portfolios/${type}`} className="ml-auto text-xs text-terminal-link">
            Back to portfolio
          </Link>
        </div>
        {error && <div role="alert" className="rounded-md border border-[#713842] bg-[#24151a] p-3 text-sm text-[#f4a6a6]">{error}</div>}
        <section className="overflow-hidden rounded-lg border border-terminal-border bg-terminal-panel">
          {loading ? (
            <div className="p-4">
              <PreloaderPanel
                state="working"
                title="Loading simulated trades"
                subtitle="Retrieving executed paper orders and realized PnL ledger..."
                variant="table"
                rows={5}
                beam={false}
              />
            </div>
          ) : trades.length === 0 ? (
            <div className="p-10 text-center text-sm text-terminal-muted">No executed trades in this portfolio session.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1050px] text-left text-xs">
                <thead className="border-b border-terminal-border text-[10px] uppercase text-terminal-muted">
                  <tr>
                    <th className="p-3">Executed</th>
                    <th className="p-3">Asset</th>
                    <th className="p-3">Side</th>
                    <th className="p-3 text-right">Quantity</th>
                    <th className="p-3 text-right">Execution price</th>
                    <th className="p-3 text-right">Gross value</th>
                    <th className="p-3 text-right">Fee</th>
                    <th className="p-3 text-right">Net value</th>
                    <th className="p-3 text-right">Realized PnL</th>
                    <th className="p-3">Source</th>
                  </tr>
                </thead>
                <tbody>
                  {trades.map((trade) => (
                    <tr key={trade.id} className="border-b border-terminal-border/60">
                      <td className="p-3 text-terminal-muted">{new Date(trade.executedAt).toLocaleString()}</td>
                      <td className="p-3">
                        <div className="font-semibold text-white">{trade.assetName}</div>
                        <div className="mt-1 text-terminal-muted">{trade.assetSymbol}</div>
                      </td>
                      <td className={`p-3 font-semibold ${trade.side === 'buy' ? 'text-[#63d7a0]' : 'text-[#f28f8f]'}`}>{trade.side.toUpperCase()}</td>
                      <td className="p-3 text-right font-mono text-terminal-secondary">{quantity(trade.quantityUnits)}</td>
                      <td className="p-3 text-right text-terminal-secondary">{trade.executionPriceUsd ? `$${trade.executionPriceUsd}` : cents(trade.executionPriceCents)}</td>
                      <td className="p-3 text-right text-terminal-secondary">{cents(trade.grossValueCents)}</td>
                      <td className="p-3 text-right text-terminal-secondary">{cents(trade.tradingFeeCents)}</td>
                      <td className="p-3 text-right text-white">{cents(trade.netValueCents)}</td>
                      <td className="p-3 text-right text-terminal-secondary">{cents(trade.realizedPnlCents)}</td>
                      <td className="p-3 text-terminal-muted">{trade.dataSource}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
