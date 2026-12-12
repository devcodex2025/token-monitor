'use client';

import { useEffect, useMemo, useState } from 'react';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import SignInModal from '@/components/SignInModal';

type PortfolioType = 'stocks' | 'crypto';

interface Portfolio {
  id: string;
  userId: string;
  portfolioType: PortfolioType;
  sessionId: string;
  initialCapitalCents: string;
  cashBalanceCents: string;
  reservedCashCents: string;
  status: 'active' | 'reset';
  createdAt: number;
  updatedAt: number;
}

interface AssetOption {
  mintAddress: string;
  name: string;
  symbol: string;
  issuer?: string | null;
  source: string;
}

function cents(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return 'N/A';
  try {
    const centsValue = BigInt(String(value));
    const negative = centsValue < 0n;
    const absolute = negative ? -centsValue : centsValue;
    return `${negative ? '-' : ''}$${(absolute / 100n).toString()}.${(
      absolute % 100n
    ).toString().padStart(2, '0')}`;
  } catch {
    return 'N/A';
  }
}

function formatQuantity(value: string): string {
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

export default function DemoPortfolioModule({
  type,
}: {
  type: PortfolioType;
}) {
  const { status } = useSession();
  const [signInOpen, setSignInOpen] = useState(false);
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [analytics, setAnalytics] = useState<Record<string, unknown> | null>(null);
  const [positions, setPositions] = useState<Array<Record<string, unknown>>>([]);
  const [trades, setTrades] = useState<Array<Record<string, unknown>>>([]);
  const [orders, setOrders] = useState<Array<Record<string, unknown>>>([]);
  const [orderType, setOrderType] = useState<'market' | 'limit' | 'stop_loss' | 'take_profit'>('market');
  const [conditionPrice, setConditionPrice] = useState('');
  const [quote, setQuote] = useState<{ priceUsd: string; priceUsdCents: string | null; quoteTimestamp: number; dataSource: string } | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [events, setEvents] = useState<Array<Record<string, unknown>>>([]);
  const [assets, setAssets] = useState<AssetOption[]>([]);
  const [assetSearch, setAssetSearch] = useState('');
  const [selectedMint, setSelectedMint] = useState('');
  const [quantity, setQuantity] = useState('');
  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const [submitting, setSubmitting] = useState(false);
  const [startingCapital, setStartingCapital] = useState('100000');

  useEffect(() => {
    if (status === 'unauthenticated') {
      setLoading(false);
      return;
    }
    if (status !== 'authenticated') return;

    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const listResponse = await fetch('/api/demo-portfolios', {
          cache: 'no-store',
        });
        if (listResponse.status === 401) {
          setPortfolio(null);
          setLoading(false);
          return;
        }
        const listPayload = await listResponse.json();
        if (!listResponse.ok) throw new Error(listPayload.error || 'Unable to load portfolios');
        let nextPortfolio = (listPayload.portfolios || []).find(
          (item: Portfolio) => item.portfolioType === type
        ) as Portfolio | undefined;
        if (!nextPortfolio) {
          const createResponse = await fetch('/api/demo-portfolios', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              portfolioType: type,
              startingCapitalUsd: startingCapital,
            }),
          });
          const createPayload = await createResponse.json();
          if (!createResponse.ok) {
            throw new Error(createPayload.error || 'Unable to create portfolio');
          }
          nextPortfolio = createPayload.portfolio;
        }
        if (!nextPortfolio) {
          throw new Error('Unable to initialize demo portfolio');
        }
        setPortfolio(nextPortfolio);

        const [positionsResponse, analyticsResponse, tradesResponse, eventsResponse, ordersResponse] =
          await Promise.all([
            fetch(`/api/demo-portfolios/${nextPortfolio.id}/positions`, {
              cache: 'no-store',
            }),
            fetch(`/api/demo-portfolios/${nextPortfolio.id}/analytics`, {
              cache: 'no-store',
            }),
            fetch(`/api/demo-portfolios/${nextPortfolio.id}/trades?limit=25`, {
              cache: 'no-store',
            }),
            fetch(`/api/demo-portfolios/${nextPortfolio.id}/events?limit=25`, {
              cache: 'no-store',
            }),
            fetch(`/api/demo-portfolios/${nextPortfolio.id}/orders?status=pending`, { cache: 'no-store' }),
          ]);
        const [positionsPayload, analyticsPayload, tradesPayload, eventsPayload, ordersPayload] =
          await Promise.all([
            positionsResponse.json(),
            analyticsResponse.json(),
            tradesResponse.json(),
            eventsResponse.json(),
            ordersResponse.json(),
          ]);
        if (positionsResponse.ok) setPositions(positionsPayload.positions || []);
        if (analyticsResponse.ok) setAnalytics(analyticsPayload);
        if (tradesResponse.ok) setTrades(tradesPayload.trades || []);
        if (eventsResponse.ok) setEvents(eventsPayload.events || []);
        if (ordersResponse.ok) setOrders(ordersPayload.orders || []);
        if (![positionsResponse, analyticsResponse, tradesResponse, eventsResponse, ordersResponse].every((response) => response.ok)) {
          setError('Some portfolio data could not be loaded. Retry by refreshing the page.');
        }

        if (type === 'stocks') {
          const assetResponse = await fetch('/api/stocks?limit=100', {
            cache: 'no-store',
          });
          const assetPayload = await assetResponse.json();
          if (assetResponse.ok) {
            setAssets(
              (assetPayload.data || []).map((asset: {
                mintAddress: string;
                companyName: string;
                tokenTicker: string;
                issuer?: { name?: string };
              }) => ({
                mintAddress: asset.mintAddress,
                name: asset.companyName,
                symbol: asset.tokenTicker,
                issuer: asset.issuer?.name || null,
                source: 'Verified Tokenized Stocks',
              }))
            );
          }
        } else {
          const assetResponse = await fetch(
            '/api/analytics/discovery?refresh=1&minLiquidity=5000',
            { cache: 'no-store' }
          );
          const assetPayload = await assetResponse.json();
          if (assetResponse.ok) {
            setAssets(
              (assetPayload.candidates || assetPayload.signals || [])
                .slice(0, 100)
                .map((asset: {
                  tokenAddress: string;
                  tokenName: string;
                  tokenSymbol: string;
                }) => ({
                  mintAddress: asset.tokenAddress,
                  name: asset.tokenName,
                  symbol: asset.tokenSymbol,
                  issuer: null,
                  source: 'CoinGecko / GeckoTerminal discovery',
                }))
            );
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load demo portfolio');
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [status, type, startingCapital]);

  useEffect(() => {
    if (status !== 'authenticated' || type !== 'stocks') return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/stocks?limit=100&q=${encodeURIComponent(assetSearch)}`, { cache: 'no-store', signal: controller.signal })
        .then(async (response) => { const payload = await response.json(); if (!response.ok) throw new Error(payload.error || 'Unable to search stocks');
          setAssets((payload.data || []).map((asset: { mintAddress: string; companyName: string; tokenTicker: string; issuer?: { name?: string } }) => ({ mintAddress: asset.mintAddress, name: asset.companyName, symbol: asset.tokenTicker, issuer: asset.issuer?.name || null, source: 'Verified Tokenized Stocks' })));
        }).catch((cause) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Unable to search stocks'); });
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [assetSearch, status, type]);

  useEffect(() => {
    setQuote(null); setQuoteError(null);
    if (!portfolio || !selectedMint) return;
    const controller = new AbortController();
    setQuoteLoading(true);
    fetch(`/api/demo-portfolios/${portfolio.id}/quote`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ assetMint: selectedMint }), signal: controller.signal })
      .then(async (response) => { const payload = await response.json(); if (!response.ok) throw new Error(payload.error || 'Quote unavailable'); setQuote(payload.quote); })
      .catch((cause) => { if (!controller.signal.aborted) setQuoteError(cause instanceof Error ? cause.message : 'Quote unavailable'); })
      .finally(() => { if (!controller.signal.aborted) setQuoteLoading(false); });
    return () => controller.abort();
  }, [portfolio, selectedMint]);

  const cancelOrder = async (id: string) => {
    if (!portfolio) return;
    setSubmitting(true); setError(null);
    try {
      const response = await fetch(`/api/demo-portfolios/${portfolio.id}/orders/${id}/cancel`, { method: 'POST' });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Unable to cancel order');
      window.location.reload();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to cancel order'); }
    finally { setSubmitting(false); }
  };

  const filteredAssets = useMemo(() => {
    const needle = assetSearch.trim().toLowerCase();
    if (!needle) return assets.slice(0, 30);
    return assets
      .filter((asset) =>
        `${asset.name} ${asset.symbol} ${asset.mintAddress}`
          .toLowerCase()
          .includes(needle)
      )
      .slice(0, 30);
  }, [assets, assetSearch]);

  const executeTrade = async () => {
    if (!portfolio || !selectedMint || !quantity || !quote || (orderType !== 'market' && !conditionPrice)) return;
    const condition = orderType === 'market' ? 'market price' : `${orderType.replace('_', ' ')} at $${conditionPrice}`;
    if (!window.confirm(`Confirm paper ${side} of ${quantity} units at ${condition}? Latest quote ${`$${quote.priceUsd}`} from ${quote.dataSource}; no real trade will be placed.`)) return;
    setSubmitting(true);
    setError(null);
    try {
      const idempotencyKey =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${selectedMint}-${side}-${quantity}`;
      const response = await fetch(
        `/api/demo-portfolios/${portfolio.id}/orders`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            side,
            quantity,
            quantityUnits: quantity,
            assetMint: selectedMint,
            orderType,
            ...(orderType === 'limit' ? { limitPriceUsd: conditionPrice } : orderType === 'stop_loss' || orderType === 'take_profit' ? { stopPriceUsd: conditionPrice } : {}),
            idempotencyKey,
          }),
        }
      );
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Simulated trade failed');
      setQuantity('');
      window.location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Simulated trade failed');
    } finally {
      setSubmitting(false);
    }
  };

  const resetPortfolio = async () => {
    if (!portfolio) return;
    if (
      !window.confirm(
        'Reset this demo portfolio? Outstanding orders are cancelled and the current positions/trades remain archived for this session.'
      )
    ) {
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/demo-portfolios/${portfolio.id}/reset`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ startingCapitalUsd: startingCapital }),
        }
      );
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Reset failed');
      window.location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (status === 'loading' || loading) {
    return (
      <main className="min-h-screen p-4 md:p-6">
        <div className="rounded-lg border border-[#1b2b3f] bg-[#101827] p-10 text-center text-sm text-[#718096]">
          Loading authenticated demo portfolio…
        </div>
      </main>
    );
  }
  if (status === 'unauthenticated') {
    return (
      <>
        <main className="min-h-screen p-4 md:p-6">
          <div className="mx-auto max-w-xl rounded-lg border border-[#503f20] bg-[#18150e] p-8 text-center">
            <div className="text-xs font-bold uppercase tracking-[0.16em] text-[#e1bf67]">
              DEMO / PAPER TRADING
            </div>
            <h1 className="mt-2 text-2xl font-bold text-white">
              Sign in to use the {type === 'stocks' ? 'Stock' : 'Crypto'} demo portfolio
            </h1>
            <p className="mt-3 text-sm leading-6 text-[#b2a98f]">
              Private balances and positions require Google or Solana wallet authentication.
              No real funds or blockchain transactions are used.
            </p>
            <button
              type="button"
              onClick={() => setSignInOpen(true)}
              className="mt-5 rounded-md bg-[#1f63d3] px-4 py-2 text-sm font-semibold text-white"
            >
              Sign In
            </button>
          </div>
        </main>
        <SignInModal open={signInOpen} onClose={() => setSignInOpen(false)} />
      </>
    );
  }

  const cashBalance = portfolio
    ? cents(portfolio.cashBalanceCents)
    : 'N/A';
  const initialCapital = portfolio
    ? cents(portfolio.initialCapitalCents)
    : 'N/A';

  return (
    <main className="min-h-screen p-4 md:p-6">
      <div className="mx-auto max-w-[1500px] space-y-5">
        <header className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#e1bf67]">
              DEMO / PAPER TRADING
            </p>
            <h1 className="mt-1 text-2xl font-bold text-white">
              {type === 'stocks' ? 'Stock' : 'Crypto'} Demo Portfolio
            </h1>
            <p className="mt-2 text-sm text-[#8e9db1]">
              Simulated USD only. No real wallet balances or blockchain transactions.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/portfolios" className="rounded-md border border-[#243751] px-3 py-2 text-xs text-[#aab8ca]">
              Overview
            </Link>
            <Link href={`/portfolios/${type}/history`} className="rounded-md border border-[#243751] px-3 py-2 text-xs text-[#aab8ca]">
              History
            </Link>
            <Link href={`/portfolios/${type}/analytics`} className="rounded-md border border-[#243751] px-3 py-2 text-xs text-[#aab8ca]">
              Analytics
            </Link>
            {portfolio && (
              <a
                href={`/api/demo-portfolios/${portfolio.id}/export`}
                className="rounded-md border border-[#243751] px-3 py-2 text-xs text-[#69aefa]"
              >
                Export CSV
              </a>
            )}
          </div>
        </header>

        {error && (
          <div role="alert" className="rounded-md border border-[#713842] bg-[#24151a] px-4 py-3 text-sm text-[#f4a6a6]">
            {error}
          </div>
        )}

        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ['Portfolio value', String(analytics?.portfolioValueCents ? cents(String(analytics.portfolioValueCents)) : 'N/A')],
            ['Initial investment', initialCapital],
            ['Virtual cash', cashBalance],
            ['Realized PnL', String(analytics?.realizedPnlCents ? cents(String(analytics.realizedPnlCents)) : '$0.00')],
            ['Unrealized PnL', String(analytics?.unrealizedPnlCents ? cents(String(analytics.unrealizedPnlCents)) : 'N/A')],
            ['Total return', String(analytics?.totalReturnPct !== null && analytics?.totalReturnPct !== undefined ? `${Number(analytics.totalReturnPct).toFixed(2)}%` : 'N/A')],
            ['Active positions', String(analytics?.activePositionCount ?? positions.length)],
            ['Completed trades', String(analytics?.completedTradeCount ?? 0)],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg border border-[#1b2b3f] bg-[#101827] p-4">
              <div className="text-[10px] uppercase text-[#718096]">{label}</div>
              <div className="mt-2 font-mono text-lg font-bold text-white">{value}</div>
            </div>
          ))}
        </section>

        <section className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-5">
            <section className="overflow-hidden rounded-lg border border-[#1b2b3f] bg-[#101827]">
              <div className="border-b border-[#1b2b3f] px-4 py-3 text-sm font-semibold text-white">
                Holdings
              </div>
              {positions.length === 0 ? (
                <div className="p-10 text-center text-sm text-[#718096]">
                  No positions in this demo portfolio.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[900px] text-left text-xs">
                    <thead className="border-b border-[#1b2b3f] text-[10px] uppercase text-[#718096]">
                      <tr>
                        <th className="p-3">Asset</th>
                        <th className="p-3 text-right">Quantity</th>
                        <th className="p-3 text-right">Avg entry</th>
                        <th className="p-3 text-right">Current price</th>
                        <th className="p-3 text-right">Market value</th>
                        <th className="p-3 text-right">Unrealized PnL</th>
                        <th className="p-3 text-right">Return</th>
                      </tr>
                    </thead>
                    <tbody>
                      {positions.map((position) => (
                        <tr key={String(position.id)} className="border-b border-[#1b2b3f]/60">
                          <td className="p-3">
                            <div className="font-semibold text-white">{String(position.assetName)}</div>
                            <div className="mt-1 text-[#718096]">{String(position.assetSymbol)}</div>
                          </td>
                          <td className="p-3 text-right font-mono text-[#aab8ca]">{formatQuantity(String(position.quantityUnits))}</td>
                          <td className="p-3 text-right text-[#aab8ca]">{typeof position.averageEntryPriceUsd === 'string' ? `$${position.averageEntryPriceUsd}` : cents(typeof position.averageEntryPriceCents === 'string' ? position.averageEntryPriceCents : null)}</td>
                          <td className="p-3 text-right text-[#aab8ca]">{typeof position.currentPriceUsd === 'string' ? `$${position.currentPriceUsd}` : cents(typeof position.currentPriceCents === 'string' ? position.currentPriceCents : null)}</td>
                          <td className="p-3 text-right text-white">{cents(typeof position.marketValueCents === 'string' ? position.marketValueCents : null)}</td>
                          <td className="p-3 text-right">{cents(typeof position.unrealizedPnlCents === 'string' ? position.unrealizedPnlCents : null)}</td>
                          <td className="p-3 text-right">{position.returnPct === null || position.returnPct === undefined ? 'N/A' : `${Number(position.returnPct).toFixed(2)}%`}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="overflow-hidden rounded-lg border border-[#1b2b3f] bg-[#101827]">
              <div className="border-b border-[#1b2b3f] px-4 py-3 text-sm font-semibold text-white">Pending paper orders</div>
              {!orders.length ? <p className="p-5 text-sm text-[#9aa6b8]">No pending orders.</p> : <ul className="divide-y divide-[#1b2b3f]">{orders.map((order) => <li key={String(order.id)} className="flex flex-wrap items-center justify-between gap-3 p-3 text-xs text-[#aab8ca]"><span>{String(order.assetSymbol)} · {String(order.side)} · {String(order.orderType).replace('_', ' ')} · {formatQuantity(String(order.quantityUnits))} · {typeof order.limitPriceUsd === 'string' ? `$${order.limitPriceUsd}` : typeof order.stopPriceUsd === 'string' ? `$${order.stopPriceUsd}` : 'N/A'}</span><button type="button" disabled={submitting} onClick={() => void cancelOrder(String(order.id))} className="text-[#e47575]">Cancel order</button></li>)}</ul>}
            </section>
            <section className="overflow-hidden rounded-lg border border-[#1b2b3f] bg-[#101827]">
              <div className="border-b border-[#1b2b3f] px-4 py-3 text-sm font-semibold text-white">
                Recent activity
              </div>
              {events.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#718096]">No portfolio events yet.</div>
              ) : (
                <div className="divide-y divide-[#1b2b3f]/60">
                  {events.slice(0, 10).map((event) => (
                    <div key={String(event.id)} className="px-4 py-3">
                      <div className="text-sm text-white">{String(event.title)}</div>
                      <div className="mt-1 text-xs text-[#718096]">{String(event.detail || '')}</div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <aside className="space-y-5">
            <section className="rounded-lg border border-[#1b2b3f] bg-[#101827] p-4">
              <h2 className="font-semibold text-white">Simulated trade</h2>
              <div className="mt-4 flex rounded-md bg-[#0a101a] p-1">
                {(['buy', 'sell'] as const).map((item) => (
                  <button
                    key={item}
                    type="button"
                    disabled={item === 'buy' && (orderType === 'stop_loss' || orderType === 'take_profit')}
                    onClick={() => setSide(item)}
                    className={`flex-1 rounded px-3 py-2 text-xs font-semibold ${
                      side === item
                        ? item === 'buy'
                          ? 'bg-[#1f63d3] text-white'
                          : 'bg-[#7c3038] text-white'
                        : 'text-[#91a0b3]'
                    }`}
                  >
                    {item === 'buy' ? 'Buy' : 'Sell'}
                  </button>
                ))}
              </div>
              <label className="mt-3 block text-[11px] uppercase text-[#718096]">Order type<select value={orderType} onChange={(event) => { const next = event.target.value as typeof orderType; setOrderType(next); if (next === 'stop_loss' || next === 'take_profit') setSide('sell'); }} className="mt-1 h-10 w-full rounded-md border border-[#23344a] bg-[#0a101a] px-3 text-sm text-white"><option value="market">Market</option><option value="limit">Limit</option><option value="stop_loss">Stop loss (sell)</option><option value="take_profit">Take profit (sell)</option></select></label>
              <input
                aria-label="Search asset"
                value={assetSearch}
                onChange={(event) => setAssetSearch(event.target.value)}
                placeholder="Search asset..."
                className="mt-3 h-10 w-full rounded-md border border-[#23344a] bg-[#0a101a] px-3 text-sm text-white"
              />
              <select
                aria-label="Asset"
                value={selectedMint}
                onChange={(event) => setSelectedMint(event.target.value)}
                className="mt-2 h-10 w-full rounded-md border border-[#23344a] bg-[#0a101a] px-3 text-sm text-white"
              >
                <option value="">Select asset</option>
                {filteredAssets.map((asset) => (
                  <option key={asset.mintAddress} value={asset.mintAddress}>
                    {asset.name} ({asset.symbol})
                  </option>
                ))}
              </select>
              {type === 'crypto' && <label className="mt-3 block text-[11px] uppercase text-[#718096]">Or enter Solana mint<input value={selectedMint} onChange={(event) => setSelectedMint(event.target.value.trim())} className="mt-1 h-10 w-full rounded-md border border-[#23344a] bg-[#0a101a] px-3 text-xs text-white" /></label>}
              <label className="mt-3 block text-[11px] uppercase text-[#718096]" htmlFor="paper-quantity">Fractional quantity</label>
              <input
                id="paper-quantity"
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
                placeholder="0.00"
                inputMode="decimal"
                className="mt-1 h-10 w-full rounded-md border border-[#23344a] bg-[#0a101a] px-3 text-sm text-white"
              />
              {orderType !== 'market' && <label className="mt-3 block text-[11px] uppercase text-[#718096]">{orderType === 'limit' ? 'Limit price (USD)' : orderType === 'stop_loss' ? 'Stop price (USD)' : 'Take-profit price (USD)'}<input type="number" min="0.000000000001" step="any" value={conditionPrice} onChange={(event) => setConditionPrice(event.target.value)} className="mt-1 h-10 w-full rounded-md border border-[#23344a] bg-[#0a101a] px-3 text-sm text-white" /></label>}
              <p role="status" className="mt-3 text-xs text-[#9aa6b8]">{quoteLoading ? 'Loading quote…' : quote ? `Latest quote ${`$${quote.priceUsd}`} · ${quote.dataSource} · ${new Date(quote.quoteTimestamp).toLocaleString()}` : quoteError || 'Select an asset for a quote.'}</p>
              <button
                type="button"
                onClick={executeTrade}
                disabled={submitting || quoteLoading || !quote || !selectedMint || !quantity || (orderType !== 'market' && !conditionPrice)}
                className="mt-3 h-10 w-full rounded-md bg-[#1f63d3] text-sm font-semibold text-white disabled:opacity-50"
              >
                {submitting
                  ? 'Executing…'
                  : orderType === 'market' ? `${side === 'buy' ? 'Simulate Buy' : 'Simulate Sell'}` : 'Create paper order'}
              </button>
            </section>

            <section className="rounded-lg border border-[#503f20] bg-[#18150e] p-4">
              <h2 className="text-sm font-semibold text-[#e1bf67]">Reset portfolio</h2>
              <label className="mt-3 block text-[11px] uppercase text-[#718096]">New virtual capital</label>
              <select
                value={startingCapital}
                onChange={(event) => setStartingCapital(event.target.value)}
                className="mt-1 h-10 w-full rounded-md border border-[#4a4028] bg-[#0a101a] px-3 text-sm text-white"
              >
                {['1000', '5000', '10000', '25000', '50000', '100000', '1000000'].map(
                  (value) => (
                    <option key={value} value={value}>
                      ${Number(value).toLocaleString()}
                    </option>
                  )
                )}
              </select>
              <button
                type="button"
                onClick={resetPortfolio}
                disabled={submitting}
                className="mt-3 h-9 w-full rounded-md border border-[#6d5731] text-xs text-[#ddb96d]"
              >
                Reset {type === 'stocks' ? 'Stock' : 'Crypto'} Portfolio
              </button>
            </section>
          </aside>
        </section>
      </div>
    </main>
  );
}
