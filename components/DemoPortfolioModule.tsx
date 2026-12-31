'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import HeroIcon from './HeroIcon';
import SignInModal from '@/components/SignInModal';
import { PreloaderPanel } from '@/components/Preloader';
import { SavedPortfolioBuy } from './SavedPortfolioBuy';
import PortfolioJsonImport from '@/components/PortfolioJsonImport';
import FeaturePlanCards from '@/components/FeaturePlanCards';
import { type Plan } from '@/lib/plans';
import PortfolioAssetLogo, { usePortfolioImages } from '@/components/PortfolioAssetLogo';
import type { OrderProcessorResult } from '@/lib/portfolioOrderProcessor';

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
  imageUrl?: string | null;
}

type OrderCheck = { state: 'checking' } | { state: 'done' | 'error'; message: string };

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
    return 'N/A';
  }
}

export default function DemoPortfolioModule({
  type,
}: {
  type: PortfolioType;
}) {
  const { status, data: session } = useSession();
  const userId = session?.user?.id;
  const [loadedUser, setLoadedUser] = useState<string | undefined>();
  const [signInOpen, setSignInOpen] = useState(false);
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);
  const [premium, setPremium] = useState(false);
  const [plan, setPlan] = useState<Plan>('free');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [analytics, setAnalytics] = useState<Record<string, unknown> | null>(null);
  const [positions, setPositions] = useState<Array<Record<string, unknown>>>([]);
  const [trades, setTrades] = useState<Array<Record<string, unknown>>>([]);
  const [orders, setOrders] = useState<Array<Record<string, unknown>>>([]);
  const [orderCheck, setOrderCheck] = useState<OrderCheck | null>(null);
  const orderCheckRequest = useRef<AbortController | null>(null);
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

  const images = usePortfolioImages(type, positions.map(position => String(position.assetMint || '')));

  const [revision, setRevision] = useState(0);
  const [needsCreation, setNeedsCreation] = useState(false);

  useLayoutEffect(() => {
    setOrderCheck(null);
    return () => {
      orderCheckRequest.current?.abort();
      orderCheckRequest.current = null;
    };
  }, [status, userId, type]);

  async function createPortfolio() {
    setSubmitting(true);
    setError(null);
    try {
      const result = await fetch('/api/demo-portfolios', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ portfolioType: type, startingCapitalUsd: startingCapital }),
      });
      if (!result.ok) throw new Error((await result.json()).error || 'Unable to create portfolio');
      setRevision(value => value + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to create portfolio');
    } finally {
      setSubmitting(false);
    }
  }

  useEffect(() => {
    setPortfolio(null); setPositions([]); setAnalytics(null); setTrades([]); setOrders([]); setEvents([]); setAssets([]); setQuote(null); setSelectedMint(''); setLoadedUser(undefined);
    const controller = new AbortController();
    if (status === 'unauthenticated') {
      setLoading(false);
      return () => controller.abort();
    }
    if (status !== 'authenticated' || !userId) return () => controller.abort();

    const load = async () => {
      setLoading(true);
      setNeedsCreation(false);
      setError(null);
      try {
        const listResponse = await fetch('/api/demo-portfolios', {
          cache: 'no-store', signal: controller.signal,
        });
        if (listResponse.status === 401) {
          setPortfolio(null);
          setLoading(false);
          return;
        }
        const listPayload = await listResponse.json();
        if (!listResponse.ok) throw new Error(listPayload.error || 'Unable to load portfolios');
        if (controller.signal.aborted) return;
        setPremium(listPayload.plan === 'premium');
        setPlan(listPayload.plan);
        const nextPortfolio = (listPayload.portfolios || []).find(
          (item: Portfolio) => item.portfolioType === type
        ) as Portfolio | undefined;
        if (!nextPortfolio) {
          setNeedsCreation(true);
          setPortfolio(null);
          return;
        }
        setPortfolio(nextPortfolio);

        const [positionsResponse, analyticsResponse, tradesResponse, eventsResponse, ordersResponse] =
          await Promise.all([
            fetch(`/api/demo-portfolios/${nextPortfolio.id}/positions`, {
              cache: 'no-store', signal: controller.signal,
            }),
            fetch(`/api/demo-portfolios/${nextPortfolio.id}/analytics`, {
              cache: 'no-store', signal: controller.signal,
            }),
            fetch(`/api/demo-portfolios/${nextPortfolio.id}/trades?limit=25`, {
              cache: 'no-store', signal: controller.signal,
            }),
            fetch(`/api/demo-portfolios/${nextPortfolio.id}/events?limit=25`, {
              cache: 'no-store', signal: controller.signal,
            }),
            fetch(`/api/demo-portfolios/${nextPortfolio.id}/orders?status=pending`, { cache: 'no-store', signal: controller.signal }),
          ]);
        const [positionsPayload, analyticsPayload, tradesPayload, eventsPayload, ordersPayload] =
          await Promise.all([
            positionsResponse.json(),
            analyticsResponse.json(),
            tradesResponse.json(),
            eventsResponse.json(),
            ordersResponse.json(),
          ]);
        if (controller.signal.aborted) return;
        if (positionsResponse.ok) setPositions(positionsPayload.positions || []);
        if (analyticsResponse.ok) setAnalytics(analyticsPayload);
        if (tradesResponse.ok) setTrades(tradesPayload.trades || []);
        if (eventsResponse.ok) setEvents(eventsPayload.events || []);
        if (ordersResponse.ok) setOrders(ordersPayload.orders || []);
        if (![positionsResponse, analyticsResponse, tradesResponse, eventsResponse, ordersResponse].every((response) => response.ok)) {
          setError('Some portfolio data could not be loaded. Retry by refreshing the page.');
        }

        if (type === 'crypto') {
          const assetResponse = await fetch(
            '/api/analytics/discovery?minLiquidity=5000',
            { cache: 'no-store', signal: controller.signal }
          );
          const assetPayload = await assetResponse.json();
          if (controller.signal.aborted) return;
          if (!assetResponse.ok) {
            setError(assetPayload.error || 'Discovery unavailable. Enter a token mint manually.');
          } else {
            setAssets(
              (assetPayload.candidates || assetPayload.signals || [])
                .slice(0, 100)
                .map((asset: {
                  tokenAddress: string;
                  tokenName: string;
                  tokenSymbol: string;
                  tokenImage?: string | null;
                }) => ({
                  mintAddress: asset.tokenAddress,
                  name: asset.tokenName,
                  symbol: asset.tokenSymbol,
                  issuer: null,
                  imageUrl: asset.tokenImage,
                  source: 'CoinGecko / GeckoTerminal discovery',
                }))
            );
          }
        }
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Unable to load demo portfolio');
      } finally {
        if (!controller.signal.aborted) { setLoadedUser(userId); setLoading(false); }
      }
    };
    void load();
    return () => controller.abort();
  }, [status, userId, type, revision]);

  useEffect(() => {
    if (status !== 'authenticated' || loadedUser !== userId || type !== 'stocks' || !portfolio) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/stocks?limit=100&q=${encodeURIComponent(assetSearch)}`, { cache: 'no-store', signal: controller.signal })
        .then(async (response) => { const payload = await response.json(); if (!response.ok) throw new Error(payload.error || 'Unable to search stocks');
          setAssets((payload.data || []).map((asset: { mintAddress: string; companyName: string; tokenTicker: string; issuer?: { name?: string }; logoUrl?: string | null }) => ({ mintAddress: asset.mintAddress, name: asset.companyName, symbol: asset.tokenTicker, issuer: asset.issuer?.name || null, imageUrl: asset.logoUrl, source: 'Verified Tokenized Stocks' })));
        }).catch((cause) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Unable to search stocks'); });
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [assetSearch, status, loadedUser, userId, type, portfolio]);

  useEffect(() => {
    setQuote(null); setQuoteError(null); setQuoteLoading(false);
    if (status !== 'authenticated' || loadedUser !== userId || !portfolio || !selectedMint) return;
    const controller = new AbortController();
    setQuoteLoading(true);
    fetch(`/api/demo-portfolios/${portfolio.id}/quote`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ assetMint: selectedMint }), signal: controller.signal })
      .then(async (response) => { const payload = await response.json(); if (!response.ok) throw new Error(payload.error || 'Quote unavailable'); setQuote(payload.quote); })
      .catch((cause) => { if (!controller.signal.aborted) setQuoteError(cause instanceof Error ? cause.message : 'Quote unavailable'); })
      .finally(() => { if (!controller.signal.aborted) setQuoteLoading(false); });
    return () => controller.abort();
  }, [portfolio, selectedMint, status, loadedUser, userId]);

  async function checkPendingOrders() {
    if (!orders.length || submitting || orderCheckRequest.current) return;
    const controller = new AbortController();
    orderCheckRequest.current = controller;
    setOrderCheck({ state: 'checking' });
    const unavailable = 'Could not check pending orders. Try again.';
    try {
      const response = await fetch('/api/demo-portfolios/process-orders', {
        method: 'POST', signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (response.status === 401) {
        setOrderCheck({ state: 'error', message: 'Your session expired. Sign in again to check pending orders.' });
        return;
      }
      if (!response.ok) {
        setOrderCheck({ state: 'error', message: response.status === 503 ? 'Order checking is temporarily unavailable. Try again.' : unavailable });
        return;
      }

      const result: OrderProcessorResult = await response.json();
      if (controller.signal.aborted) return;
      const summary = `${result.processed + result.expired} reviewed, ${result.filled} filled, ${result.expired} expired, ${result.rejected} rejected.`;
      const message = result.errors.length ? `${summary} Some orders encountered an error. Review the pending list before checking again.` : summary;
      setOrderCheck({ state: 'done', message });
      setRevision(value => value + 1);
    } catch {
      if (!controller.signal.aborted) setOrderCheck({ state: 'error', message: unavailable });
    } finally {
      if (orderCheckRequest.current === controller) orderCheckRequest.current = null;
    }
  }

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

  if (status === 'authenticated' && !userId) {
    return <main className="min-h-screen p-4 md:p-6"><p role="alert" className="rounded-md border border-terminal-border bg-terminal-panel p-4 text-sm text-terminal-secondary">Your session is missing an account ID. Sign out and sign in again to access your demo portfolio.</p></main>;
  }

  if (status === 'loading' || (status === 'authenticated' && (loadedUser !== userId || (loading && !portfolio)))) {
    return (
      <main className="min-h-screen p-4 md:p-6">
        <div className="mx-auto max-w-[1500px]">
          <PreloaderPanel
            state="working"
            title="Loading authenticated demo portfolio"
            subtitle="Syncing virtual cash balance, open positions, and live quotes..."
            variant="metrics"
            rows={4}
          />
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
              className="mt-5 rounded-md bg-terminal-button px-4 py-2 text-sm font-semibold text-white"
            >
              Sign In
            </button>
          </div>
        </main>
        <SignInModal open={signInOpen} onClose={() => setSignInOpen(false)} />
      </>
    );
  }

  const capitalSelector = (
              <select id="capital"
                value={startingCapital}
                onChange={(event) => setStartingCapital(event.target.value)}
                className="mt-1 h-10 w-full rounded-md border border-[#4a4028] bg-terminal-side px-3 text-sm text-white"
              >
                {['1000', '5000', '10000', '25000', '50000', '100000', '1000000'].map(
                  (value) => (
                    <option key={value} value={value}>
                      ${Number(value).toLocaleString()}
                    </option>
                  )
                )}
              </select>
  );

  if (!portfolio) {
    return (
      <main className="mx-auto max-w-lg p-6">
        <section className="space-y-4 rounded-lg border border-[#503f20] bg-[#18150e] p-6">
          <p className="text-xs font-bold text-[#e1bf67]">DEMO / PAPER TRADING</p>
          <h1 className="text-xl font-bold text-white">{type === 'stocks' ? 'Stock' : 'Crypto'} Demo Portfolio</h1>
          {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
          {needsCreation ? <>
            <p className="text-sm text-[#b2a98f]">Choose a simulated balance. No real funds or blockchain transactions are used.</p>
            <label htmlFor="capital" className="block text-sm text-white">Starting virtual capital (USD)</label>
            {capitalSelector}
            <button disabled={submitting} onClick={createPortfolio} className="terminal-button-primary w-full py-3">
              {submitting ? 'Creating…' : 'Create demo portfolio'}
            </button>
          </> : <button onClick={() => setRevision(value => value + 1)} className="terminal-button-secondary p-3">Retry</button>}
        </section>
      </main>
    );
  }

  const cashBalance = portfolio
    ? cents(portfolio.cashBalanceCents)
    : 'N/A';
  const initialCapital = portfolio
    ? cents(portfolio.initialCapitalCents)
    : 'N/A';

  return (
    <main className="paper-dashboard min-h-screen p-4 md:p-6">
      <div className="mx-auto max-w-[1500px] space-y-5">
        <header className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-terminal-accent">
              DEMO / PAPER TRADING
            </p>
            <h1 className="mt-1 text-2xl font-bold text-white">
              {type === 'stocks' ? 'Stock' : 'Crypto'} Demo Portfolio
            </h1>
            <p className="mt-2 text-sm text-terminal-secondary">
              Paper trades use virtual USD. Buying with USDC requires separate wallet approval.
            </p>
          </div>
          <div className="paper-tools">
            <Link href="/portfolios" className="rounded-md border border-terminal-line px-3 py-2 text-xs text-terminal-secondary">
              <HeroIcon name="Briefcase"/>Overview
            </Link>
            <Link href={`/portfolios/${type}/history`} className="rounded-md border border-terminal-line px-3 py-2 text-xs text-terminal-secondary">
              <HeroIcon name="DocumentChartBar"/>History
            </Link>
            <Link href={`/portfolios/${type}/analytics`} className="rounded-md border border-terminal-line px-3 py-2 text-xs text-terminal-secondary">
              <HeroIcon name="activity"/>Analytics
            </Link>
            {portfolio && (
              <a
                href={`/api/demo-portfolios/${portfolio.id}/export`}
                className="rounded-md border border-terminal-line px-3 py-2 text-xs text-terminal-link"
              >
                <HeroIcon name="ArrowUpRight"/>Export CSV
              </a>
            )}
          </div>
        </header>

        {error && (
          <div role="alert" className="rounded-md border border-[#713842] bg-[#24151a] px-4 py-3 text-sm text-[#f4a6a6]">
            {error}
          </div>
        )}

        <section aria-label="Portfolio metrics" className="paper-metrics grid grid-cols-2 sm:grid-cols-4">
          {[
            ['Portfolio value', String(analytics?.portfolioValueCents ? cents(String(analytics.portfolioValueCents)) : 'N/A')],
            ['Initial investment', initialCapital],
            ['Virtual cash', cashBalance],
            ['Realized PnL', String(analytics?.realizedPnlCents != null ? cents(String(analytics.realizedPnlCents)) : 'N/A')],
            ['Unrealized PnL', String(analytics?.unrealizedPnlCents ? cents(String(analytics.unrealizedPnlCents)) : 'N/A')],
            ['Total return', String(analytics?.totalReturnPct !== null && analytics?.totalReturnPct !== undefined ? `${Number(analytics.totalReturnPct).toFixed(2)}%` : 'N/A')],
            ['Active positions', String(analytics?.activePositionCount ?? positions.length)],
            ['Completed trades', String(analytics?.completedTradeCount ?? 'N/A')],
          ].map(([label, value]) => (
            <div key={label} className="min-w-0 py-3">
              <div className="text-xs text-terminal-secondary">{label}</div>
              <div className="mt-1 text-base font-semibold tabular-nums text-white">{value}</div>
            </div>
          ))}
        </section>

        <FeaturePlanCards feature="positions" count={positions.length} currentPlan={plan} />
        <section id="demo-portfolio-holdings" className="scroll-mt-24 overflow-hidden rounded-lg border border-terminal-border bg-terminal-panel">
              <div className="holdings-head" id="buy-portfolio">
                <h2>Holdings <span>{positions.length}</span></h2>
                <SavedPortfolioBuy key={portfolio.sessionId + revision} portfolio={portfolio}/>
              </div>
              {positions.length === 0 ? (
                <div className="p-10 text-center text-sm text-terminal-muted">
                  No positions in this demo portfolio.
                </div>
              ) : (
                <table className="paper-table w-full text-left tabular-nums">
                    <caption className="sr-only">Demo portfolio holdings</caption>
                    <thead className="border-b border-terminal-border text-xs text-terminal-muted">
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
                        <tr key={String(position.id)} className="border-b border-terminal-border/60">
                          <td className="p-3">
                            <div className="flex items-center gap-2"><PortfolioAssetLogo type={type} mint={String(position.assetMint || '')} symbol={String(position.assetSymbol || '?')} src={assets.find(asset => asset.mintAddress === position.assetMint)?.imageUrl} images={images} /><div><div className="font-semibold text-white">{String(position.assetName)}</div><div className="mt-1 text-terminal-muted">{String(position.assetSymbol)}</div></div></div>
                          </td>
                          <td data-label="Quantity" className="p-3 text-right font-mono text-terminal-secondary">{formatQuantity(String(position.quantityUnits))}</td>
                          <td data-label="Avg entry" className="p-3 text-right text-terminal-secondary">{typeof position.averageEntryPriceUsd === 'string' ? `$${position.averageEntryPriceUsd}` : cents(typeof position.averageEntryPriceCents === 'string' ? position.averageEntryPriceCents : null)}</td>
                          <td data-label="Current price" className="p-3 text-right text-terminal-secondary">{typeof position.currentPriceUsd === 'string' ? `$${position.currentPriceUsd}` : cents(typeof position.currentPriceCents === 'string' ? position.currentPriceCents : null)}</td>
                          <td data-label="Market value" className="p-3 text-right text-white">{cents(typeof position.marketValueCents === 'string' ? position.marketValueCents : null)}</td>
                          <td data-label="Unrealized PnL" className="p-3 text-right">{cents(typeof position.unrealizedPnlCents === 'string' ? position.unrealizedPnlCents : null)}</td>
                          <td data-direction={Math.sign(Number(position.returnPct))} data-label="Return" className="p-3 text-right"><span>{position.returnPct === null || position.returnPct === undefined ? 'N/A' : `${Number(position.returnPct).toFixed(2)}%`}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
              )}
            </section>

        <section className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0 space-y-5">
            <section className="overflow-hidden rounded-lg border border-terminal-border bg-terminal-panel">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-terminal-border px-4 py-3">
                <div>
                  <h2 className="text-sm font-semibold text-white">Pending paper orders</h2>
                  <p className="mt-1 text-xs text-terminal-secondary">In manual mode, this button checks pending orders in both of your demo portfolios using current quotes.</p>
                </div>
                <button
                  type="button"
                  disabled={!orders.length || submitting || orderCheck?.state === 'checking'}
                  onClick={checkPendingOrders}
                  className="rounded-md border border-terminal-line px-3 py-2 text-xs font-semibold text-terminal-link disabled:opacity-50"
                >
                  {orderCheck?.state === 'checking' ? 'Checking orders…' : 'Check pending orders'}
                </button>
              </div>
              {orderCheck && orderCheck.state !== 'checking' && (
                <p role={orderCheck.state === 'error' ? 'alert' : 'status'} className={`border-b border-terminal-border px-4 py-3 text-xs ${orderCheck.state === 'error' ? 'text-red-300' : 'text-terminal-secondary'}`}>
                  {orderCheck.message}
                </p>
              )}
              {!orders.length ? <p className="p-5 text-sm text-terminal-secondary">No pending orders.</p> : <ul className="divide-y divide-terminal-border">{orders.map((order) => <li key={String(order.id)} className="flex flex-wrap items-center justify-between gap-3 p-3 text-xs text-terminal-secondary"><span>{String(order.assetSymbol)} · {String(order.side)} · {String(order.orderType).replace('_', ' ')} · {formatQuantity(String(order.quantityUnits))} · {typeof order.limitPriceUsd === 'string' ? `$${order.limitPriceUsd}` : typeof order.stopPriceUsd === 'string' ? `$${order.stopPriceUsd}` : 'N/A'}</span><button type="button" disabled={submitting} onClick={() => void cancelOrder(String(order.id))} className="text-[#e47575]">Cancel order</button></li>)}</ul>}
            </section>
            <section className="overflow-hidden rounded-lg border border-terminal-border bg-terminal-panel">
              <div className="border-b border-terminal-border px-4 py-3 text-sm font-semibold text-white">
                Recent activity
              </div>
              {events.length === 0 ? (
                <div className="p-8 text-center text-sm text-terminal-muted">No portfolio events yet.</div>
              ) : (
                <div className="divide-y divide-terminal-border/60">
                  {events.slice(0, 10).map((event) => (
                    <div key={String(event.id)} className="px-4 py-3">
                      <div className="text-sm text-white">{String(event.title)}</div>
                      <div className="mt-1 text-xs text-terminal-muted">{String(event.detail || '')}</div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <aside className="space-y-5">
            <section className="rounded-lg border border-terminal-border bg-terminal-panel p-4">
              <h2 className="font-semibold text-white">Simulated trade</h2>
              <div className="mt-4 flex rounded-md bg-terminal-side p-1">
                {(['buy', 'sell'] as const).map((item) => (
                  <button
                    key={item}
                    type="button"
                    disabled={item === 'buy' && (orderType === 'stop_loss' || orderType === 'take_profit')}
                    onClick={() => setSide(item)}
                    className={`flex-1 rounded px-3 py-2 text-xs font-semibold ${
                      side === item
                        ? item === 'buy'
                          ? 'bg-terminal-button text-white'
                          : 'bg-[#7c3038] text-white'
                        : 'text-[#91a0b3]'
                    }`}
                  >
                    {item === 'buy' ? 'Buy' : 'Sell'}
                  </button>
                ))}
              </div>
              <label className="mt-3 block text-[11px] uppercase text-terminal-muted">Order type<select value={orderType} onChange={(event) => { const next = event.target.value as typeof orderType; setOrderType(next); if (next === 'stop_loss' || next === 'take_profit') setSide('sell'); }} className="mt-1 h-10 w-full rounded-md border border-terminal-line bg-terminal-side px-3 text-sm text-white"><option value="market">Market</option><option value="limit">Limit</option><option value="stop_loss">Stop loss (sell)</option><option value="take_profit">Take profit (sell)</option></select></label>
              <input
                aria-label="Search asset"
                value={assetSearch}
                onChange={(event) => setAssetSearch(event.target.value)}
                placeholder="Search asset..."
                className="mt-3 h-10 w-full rounded-md border border-terminal-line bg-terminal-side px-3 text-sm text-white"
              />
              <select
                aria-label="Asset"
                value={selectedMint}
                onChange={(event) => setSelectedMint(event.target.value)}
                className="mt-2 h-10 w-full rounded-md border border-terminal-line bg-terminal-side px-3 text-sm text-white"
              >
                <option value="">Select asset</option>
                {filteredAssets.map((asset) => (
                  <option key={asset.mintAddress} value={asset.mintAddress}>
                    {asset.name} ({asset.symbol})
                  </option>
                ))}
              </select>
              {selectedMint && assets.find(asset => asset.mintAddress === selectedMint) && <div className="mt-2 flex items-center gap-2 text-xs text-terminal-secondary"><PortfolioAssetLogo type={type} mint={selectedMint} symbol={assets.find(asset => asset.mintAddress === selectedMint)?.symbol || '?'} src={assets.find(asset => asset.mintAddress === selectedMint)?.imageUrl} images={images} size={20} /><span>{assets.find(asset => asset.mintAddress === selectedMint)?.name}</span></div>}
              {type === 'crypto' && <label className="mt-3 block text-[11px] uppercase text-terminal-muted">Or enter Solana mint<input value={selectedMint} onChange={(event) => setSelectedMint(event.target.value.trim())} className="mt-1 h-10 w-full rounded-md border border-terminal-line bg-terminal-side px-3 text-xs text-white" /></label>}
              <label className="mt-3 block text-[11px] uppercase text-terminal-muted" htmlFor="paper-quantity">Fractional quantity</label>
              <input
                id="paper-quantity"
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
                placeholder="0.00"
                inputMode="decimal"
                className="mt-1 h-10 w-full rounded-md border border-terminal-line bg-terminal-side px-3 text-sm text-white"
              />
              {orderType !== 'market' && <label className="mt-3 block text-[11px] uppercase text-terminal-muted">{orderType === 'limit' ? 'Limit price (USD)' : orderType === 'stop_loss' ? 'Stop price (USD)' : 'Take-profit price (USD)'}<input type="number" min="0.000000000001" step="any" value={conditionPrice} onChange={(event) => setConditionPrice(event.target.value)} className="mt-1 h-10 w-full rounded-md border border-terminal-line bg-terminal-side px-3 text-sm text-white" /></label>}
              <p role="status" className="mt-3 text-xs text-terminal-secondary">{quoteLoading ? 'Loading quote…' : quote ? `Latest quote ${`$${quote.priceUsd}`} · ${quote.dataSource} · ${new Date(quote.quoteTimestamp).toLocaleString()}` : quoteError || 'Select an asset for a quote.'}</p>
              <button
                type="button"
                onClick={executeTrade}
                disabled={submitting || quoteLoading || !quote || !selectedMint || !quantity || (orderType !== 'market' && !conditionPrice)}
                className="mt-3 h-10 w-full rounded-md bg-terminal-button text-sm font-semibold text-white disabled:opacity-50"
              >
                {submitting
                  ? 'Executing…'
                  : orderType === 'market' ? `${side === 'buy' ? 'Simulate Buy' : 'Simulate Sell'}` : 'Create paper order'}
              </button>
            </section>

            {portfolio && (
              <PortfolioJsonImport key={portfolio.sessionId} type={type} portfolioId={portfolio.id}
                sessionId={portfolio.sessionId} premium={premium} currentPlan={plan} onImported={() => setRevision(value => value + 1)}
              />
            )}

            <section className="rounded-lg border border-[#503f20] bg-[#18150e] p-4">
              <h2 className="text-sm font-semibold text-[#e1bf67]">Reset portfolio</h2>
              <label htmlFor="capital" className="mt-3 block text-[11px] uppercase text-terminal-muted">New virtual capital</label>
              {capitalSelector}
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
