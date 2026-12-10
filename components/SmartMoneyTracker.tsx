'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { WalletAuditResponse } from '@/types/coingecko';
import type {
  SmartMoneyPeriod,
  SubglowPeriodMetric,
  VerifiedSmartMoneyWallet,
} from '@/lib/smartMoney';
import { shortenAddress } from '@/lib/utils';

const WATCHLIST_STORAGE_KEY = 'smartMoneyWalletWatchlist:v1';
const PERIODS: SmartMoneyPeriod[] = ['24h', '7d', '30d', '90d'];

interface WalletListResponse {
  wallets: VerifiedSmartMoneyWallet[];
  candidateCount: number;
  excludedCount: number;
  checkedAt: number;
  rpcSource: string;
}

interface MetricsResponse {
  walletAddress: string;
  periods: Record<SmartMoneyPeriod, SubglowPeriodMetric>;
  winRate: number | null;
  wins: number | null;
  losses: number | null;
  source: string;
  lastUpdated: number;
}

interface WalletActivity {
  signature: string;
  timestamp: number;
  type: 'SWAP';
  tokenMints: string[];
}

interface ActivityResponse {
  walletAddress: string;
  period: SmartMoneyPeriod;
  activities: WalletActivity[];
  rawTransactions: number;
  pagesFetched: number;
  hasMore: boolean;
  historyComplete: boolean;
  source: string;
  lastUpdated: number;
}

interface OverlapResponse {
  period: SmartMoneyPeriod;
  overlaps: Array<{ mint: string; solscanUrl: string; wallets: string[] }>;
  coverage: {
    walletsQueried: number;
    walletsWithDecodedPurchases: number;
    rawTransactions: number;
    walletsWithIncompleteHistory: string[];
  };
  lastUpdated: number;
}

function formatUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'Not reported';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: Math.abs(value) < 1 ? 4 : 2,
  }).format(value);
}

function formatSol(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'Not reported';
  return `${value > 0 ? '+' : ''}${value.toLocaleString('en-US', {
    maximumFractionDigits: 3,
  })} SOL`;
}

function formatTimestamp(value: number | null | undefined): string {
  if (!value) return 'Not yet updated';
  return new Date(value).toLocaleString();
}

function getErrorMessage(payload: unknown, fallback: string): string {
  if (
    typeof payload === 'object' &&
    payload !== null &&
    'error' in payload &&
    typeof payload.error === 'string'
  ) {
    return payload.error;
  }
  return fallback;
}

function mergeActivities(current: WalletActivity[], incoming: WalletActivity[]) {
  const bySignature = new Map(current.map((activity) => [activity.signature, activity]));
  for (const activity of incoming) bySignature.set(activity.signature, activity);
  return Array.from(bySignature.values())
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, 1000);
}

function MetricCard({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail?: string;
}) {
  return (
    <div className="terminal-panel min-w-0 p-4">
      <p className="text-[11px] uppercase tracking-wide text-terminal-muted">{label}</p>
      <p className="mt-2 break-words text-lg font-semibold text-terminal-text">{value}</p>
      {detail && <p className="mt-1 text-[11px] text-terminal-muted">{detail}</p>}
    </div>
  );
}

function WalletAvatar({
  wallet,
  className,
}: {
  wallet: VerifiedSmartMoneyWallet;
  className: string;
}) {
  const [unavailable, setUnavailable] = useState(false);
  const initials = wallet.name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] || '')
    .join('')
    .toUpperCase();

  if (unavailable) {
    return (
      <span
        aria-hidden="true"
        className={`${className} flex items-center justify-center font-semibold text-terminal-muted`}
      >
        {initials}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={wallet.avatarUrl}
      alt=""
      loading="lazy"
      onError={() => setUnavailable(true)}
      className={className}
    />
  );
}

export default function SmartMoneyTracker() {
  const [wallets, setWallets] = useState<VerifiedSmartMoneyWallet[]>([]);
  const [selectedAddress, setSelectedAddress] = useState('');
  const [period, setPeriod] = useState<SmartMoneyPeriod>('7d');
  const [watchlist, setWatchlist] = useState<string[]>([]);
  const [watchlistLoaded, setWatchlistLoaded] = useState(false);
  const [walletsLoading, setWalletsLoading] = useState(true);
  const [walletsError, setWalletsError] = useState<string | null>(null);
  const [excludedCount, setExcludedCount] = useState(0);
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  const [rpcSource, setRpcSource] = useState('');
  const [metrics, setMetrics] = useState<MetricsResponse | null>(null);
  const [metricsLoading, setMetricsLoading] = useState(false);
  const [metricsError, setMetricsError] = useState<string | null>(null);
  const [audit, setAudit] = useState<WalletAuditResponse | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [activities, setActivities] = useState<WalletActivity[]>([]);
  const [activityMeta, setActivityMeta] = useState<ActivityResponse | null>(null);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityError, setActivityError] = useState<string | null>(null);
  const [overlaps, setOverlaps] = useState<OverlapResponse | null>(null);
  const [overlapsLoading, setOverlapsLoading] = useState(false);
  const [overlapsError, setOverlapsError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(WATCHLIST_STORAGE_KEY);
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setWatchlist(Array.from(new Set(parsed.filter((value): value is string => typeof value === 'string'))));
        }
      }
    } catch (error) {
      console.warn('Could not read the Smart Money watchlist from local storage', error);
    } finally {
      setWatchlistLoaded(true);
    }

    const controller = new AbortController();
    setWalletsLoading(true);
    fetch('/api/smart-money/wallets', { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        const payload = (await response.json()) as WalletListResponse & { error?: string };
        if (!response.ok) throw new Error(payload.error || 'Unable to verify seed wallets');
        setWallets(payload.wallets);
        setExcludedCount(payload.excludedCount);
        setCheckedAt(payload.checkedAt);
        setRpcSource(payload.rpcSource);
        setSelectedAddress((current) =>
          current && payload.wallets.some((wallet) => wallet.address === current)
            ? current
            : payload.wallets[0]?.address || ''
        );
        setWalletsError(null);
      })
      .catch((error) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setWalletsError(error instanceof Error ? error.message : 'Unable to verify seed wallets');
      })
      .finally(() => setWalletsLoading(false));
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!watchlistLoaded) return;
    try {
      window.localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(watchlist));
    } catch (error) {
      console.warn('Could not save the Smart Money watchlist to local storage', error);
    }
  }, [watchlist, watchlistLoaded]);

  useEffect(() => {
    if (walletsLoading || walletsError || wallets.length === 0 || !watchlistLoaded) return;
    const confirmedAddresses = new Set(wallets.map((wallet) => wallet.address));
    setWatchlist((current) => current.filter((address) => confirmedAddresses.has(address)));
  }, [wallets, walletsError, walletsLoading, watchlistLoaded]);

  const selectedWallet = useMemo(
    () => wallets.find((wallet) => wallet.address === selectedAddress) || null,
    [wallets, selectedAddress]
  );

  const filteredWallets = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return wallets;
    return wallets.filter((wallet) =>
      `${wallet.name} ${wallet.csvName} ${wallet.address}`.toLowerCase().includes(query)
    );
  }, [wallets, search]);

  useEffect(() => {
    if (!selectedWallet) return;
    const controller = new AbortController();
    setMetrics(null);
    setAudit(null);
    setMetricsLoading(true);
    setAuditLoading(true);
    setMetricsError(null);
    setAuditError(null);

    fetch(`/api/smart-money/wallets/${selectedWallet.address}/metrics`, {
      signal: controller.signal,
      cache: 'no-store',
    })
      .then(async (response) => {
        const payload = (await response.json()) as MetricsResponse & { error?: string };
        if (!response.ok) throw new Error(payload.error || 'Unable to load source metrics');
        setMetrics(payload);
      })
      .catch((error) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setMetricsError(error instanceof Error ? error.message : 'Unable to load source metrics');
      })
      .finally(() => setMetricsLoading(false));

    fetch('/api/cg/wallet-audit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ walletAddress: selectedWallet.address }),
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload = (await response.json()) as WalletAuditResponse & { error?: string };
        if (!response.ok) throw new Error(payload.error || 'Unable to value wallet holdings');
        setAudit(payload);
      })
      .catch((error) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setAuditError(error instanceof Error ? error.message : 'Unable to value wallet holdings');
      })
      .finally(() => setAuditLoading(false));
    return () => controller.abort();
  }, [selectedWallet]);

  useEffect(() => {
    if (!selectedWallet) return;
    const controller = new AbortController();
    let active = true;
    let pollTimer: ReturnType<typeof setInterval> | undefined;
    setActivities([]);
    setActivityMeta(null);
    setActivityLoading(true);
    setActivityError(null);

    const fetchActivity = async (mode: 'history' | 'latest') => {
      const response = await fetch(
        `/api/smart-money/wallets/${selectedWallet.address}/activity?period=${period}&mode=${mode}`,
        { signal: controller.signal, cache: 'no-store' }
      );
      const payload = (await response.json()) as ActivityResponse & { error?: string };
      if (!response.ok) throw new Error(payload.error || 'Unable to load wallet activity');
      if (!active) return;
      setActivities((current) =>
        mode === 'history' ? mergeActivities([], payload.activities) : mergeActivities(current, payload.activities)
      );
      setActivityMeta((current) => ({
        ...payload,
        activities: mode === 'history'
          ? payload.activities
          : mergeActivities(current?.activities || [], payload.activities),
      }));
      setActivityError(null);
      return true;
    };

    fetchActivity('history')
      .then((loaded) => {
        if (loaded && active) {
          pollTimer = setInterval(() => {
            fetchActivity('latest').catch((error) => {
              if (error instanceof DOMException && error.name === 'AbortError') return;
              if (active) {
                setActivityError(error instanceof Error ? error.message : 'Live activity refresh failed');
              }
            });
          }, 30_000);
        }
      })
      .catch((error) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setActivityError(error instanceof Error ? error.message : 'Unable to load wallet activity');
      })
      .finally(() => {
        if (active) setActivityLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [selectedWallet, period]);

  const toggleWatchlist = useCallback((address: string) => {
    setWatchlist((current) =>
      current.some((item) => item === address)
        ? current.filter((item) => item !== address)
        : [...current, address]
    );
    setOverlaps(null);
    setOverlapsError(null);
  }, []);

  const detectOverlaps = async () => {
    if (watchlist.length < 2) {
      setOverlapsError('Add at least two wallets to your watchlist to compare purchases.');
      return;
    }
    setOverlapsLoading(true);
    setOverlapsError(null);
    setOverlaps(null);
    try {
      const response = await fetch('/api/smart-money/overlaps', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ walletAddresses: watchlist, period }),
      });
      const payload = (await response.json()) as OverlapResponse & { error?: string };
      if (!response.ok) throw new Error(payload.error || 'Unable to compare wallet purchases');
      setOverlaps(payload);
    } catch (error) {
      setOverlapsError(error instanceof Error ? error.message : 'Unable to compare wallet purchases');
    } finally {
      setOverlapsLoading(false);
    }
  };

  const selectedMetrics = metrics?.periods[period];
  const isWatched = (address: string) => watchlist.includes(address);

  return (
    <section className="space-y-5 pb-24">
      <header className="terminal-panel flex flex-col gap-3 p-5 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-xs font-mono uppercase tracking-widest text-terminal-success">Token Monitor / Smart Money</p>
          <h1 className="mt-1 text-xl font-bold text-terminal-text">KOL Wallet Tracker</h1>
          <p className="mt-1 max-w-3xl text-sm text-terminal-muted">
            Candidate labels are public claims, not verified identities. Missing source metrics remain unavailable.
          </p>
        </div>
        <div className="text-xs text-terminal-muted">
          Seed verification: {walletsLoading ? 'checking RPC + public profiles…' : `${wallets.length} of ${wallets.length + excludedCount} candidates confirmed`}
          <div className="mt-1">Sources: {rpcSource || 'Solana RPC'} + Subglow/Kolscan</div>
          <div className="mt-1">Last checked: {formatTimestamp(checkedAt)}</div>
        </div>
      </header>

      {walletsError && (
        <div role="alert" className="rounded-md border border-terminal-danger/40 bg-terminal-danger/10 p-4 text-sm text-terminal-danger">
          Could not verify the candidate list: {walletsError}. No unverified candidates are shown.
        </div>
      )}

      {excludedCount > 0 && (
        <p className="text-xs text-terminal-muted">
          {excludedCount} candidate{excludedCount === 1 ? '' : 's'} excluded because address or profile association could not be confirmed.
        </p>
      )}

      <div className="grid gap-5 xl:grid-cols-[320px_minmax(0,1fr)]">
        <aside className="terminal-panel overflow-hidden">
          <div className="space-y-3 border-b border-terminal-border/60 p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold text-terminal-text">Public-label candidates</h2>
              <span className="rounded bg-terminal-bg px-2 py-1 text-xs font-mono text-terminal-muted">{wallets.length}</span>
            </div>
            <input
              aria-label="Search wallets"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search name or address"
              className="w-full rounded-md border border-terminal-border bg-terminal-bg px-3 py-2 text-sm text-terminal-text outline-none focus:border-terminal-success"
            />
          </div>
          <div className="max-h-[720px] space-y-1 overflow-y-auto p-2">
            {walletsLoading && <p className="p-3 text-sm text-terminal-muted">Verifying seed candidates…</p>}
            {!walletsLoading && filteredWallets.length === 0 && (
              <p className="p-3 text-sm text-terminal-muted">No confirmed candidates match this search.</p>
            )}
            {filteredWallets.map((wallet) => (
              <div
                key={wallet.address}
                className={`flex items-center gap-3 rounded-md border p-2 ${
                  selectedAddress === wallet.address
                    ? 'border-terminal-success/60 bg-terminal-success/10'
                    : 'border-transparent hover:border-terminal-border hover:bg-terminal-bg/70'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedAddress(wallet.address)}
                  aria-pressed={selectedAddress === wallet.address}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <WalletAvatar
                    wallet={wallet}
                    className="h-10 w-10 shrink-0 rounded-full border border-terminal-border bg-terminal-bg object-cover"
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-terminal-text">{wallet.name}</span>
                    <span className="block font-mono text-[11px] text-terminal-muted">{shortenAddress(wallet.address, 5)}</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => toggleWatchlist(wallet.address)}
                  aria-label={`${isWatched(wallet.address) ? 'Remove' : 'Add'} ${wallet.name} ${isWatched(wallet.address) ? 'from' : 'to'} watchlist`}
                  aria-pressed={isWatched(wallet.address)}
                  className={`rounded border px-2 py-1 text-xs ${
                    isWatched(wallet.address)
                      ? 'border-terminal-success/50 text-terminal-success'
                      : 'border-terminal-border text-terminal-muted hover:text-terminal-text'
                  }`}
                >
                  {isWatched(wallet.address) ? 'Watching' : '+ Watch'}
                </button>
              </div>
            ))}
          </div>
        </aside>

        <div className="min-w-0 space-y-5">
          {selectedWallet ? (
            <>
              <article className="terminal-panel p-5">
                <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                  <div className="flex min-w-0 items-center gap-4">
                    <WalletAvatar
                      key={selectedWallet.address}
                      wallet={selectedWallet}
                      className="h-16 w-16 shrink-0 rounded-full border border-terminal-border bg-terminal-bg object-cover"
                    />
                    <div className="min-w-0">
                      <h2 className="break-words text-lg font-bold text-terminal-text">{selectedWallet.name}</h2>
                      <p className="mt-1 break-all font-mono text-xs text-terminal-muted">{selectedWallet.address}</p>
                      <p className="mt-2 text-xs text-amber-300">
                        Public label only — the profile states the name is self-published; identity is not verified.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleWatchlist(selectedWallet.address)}
                    className="terminal-button-secondary shrink-0 px-3 py-2 text-xs"
                  >
                    {isWatched(selectedWallet.address) ? 'Remove from watchlist' : 'Add to my watchlist'}
                  </button>
                </div>
                <div className="mt-4 flex flex-wrap gap-2 text-xs">
                  <a className="terminal-button-secondary px-3 py-2" href={selectedWallet.twitterUrl} target="_blank" rel="noreferrer">X profile</a>
                  <a className="terminal-button-secondary px-3 py-2" href={selectedWallet.kolscanUrl} target="_blank" rel="noreferrer">Kolscan</a>
                  <a className="terminal-button-secondary px-3 py-2" href={selectedWallet.subglowUrl} target="_blank" rel="noreferrer">Subglow</a>
                  <a className="terminal-button-secondary px-3 py-2" href={selectedWallet.solscanUrl} target="_blank" rel="noreferrer">Solscan</a>
                </div>
              </article>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2" role="group" aria-label="Analytics period">
                  {PERIODS.map((item) => (
                    <button
                      key={item}
                      type="button"
                      aria-pressed={period === item}
                      onClick={() => setPeriod(item)}
                      className={`rounded-md border px-3 py-2 text-xs font-semibold ${
                        period === item
                          ? 'border-terminal-success bg-terminal-success text-white'
                          : 'border-terminal-border bg-terminal-panel text-terminal-muted hover:text-terminal-text'
                      }`}
                    >
                      {item}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-terminal-muted">
                  Source data last updated: {formatTimestamp(metrics?.lastUpdated)}
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <MetricCard
                  label={`Realized PnL · ${period}`}
                  value={metricsLoading ? 'Loading…' : formatUsd(selectedMetrics?.realizedPnlUsd)}
                  detail={selectedMetrics?.realizedPnlSol === null || selectedMetrics?.realizedPnlSol === undefined
                    ? 'Not reported by Subglow'
                    : formatSol(selectedMetrics.realizedPnlSol)}
                />
                <MetricCard
                  label={`Trades · ${period}`}
                  value={metricsLoading
                    ? 'Loading…'
                    : selectedMetrics?.trades === null || selectedMetrics?.trades === undefined
                      ? 'Not reported'
                      : selectedMetrics.trades.toLocaleString('en-US')}
                  detail="Source-reported count"
                />
                <MetricCard
                  label="Win rate · 30d leaderboard"
                  value={metricsLoading
                    ? 'Loading…'
                    : metrics?.winRate === null || metrics?.winRate === undefined
                      ? 'Not reported'
                      : `${metrics.winRate}%`}
                  detail={metrics?.wins !== null && metrics?.wins !== undefined &&
                    metrics.losses !== null && metrics.losses !== undefined
                    ? `${metrics.wins.toLocaleString()} wins / ${metrics.losses.toLocaleString()} losses`
                    : 'Subglow leaderboard only'}
                />
                <MetricCard
                  label="Portfolio value · partial"
                  value={auditLoading ? 'Loading…' : formatUsd(audit?.summary.totalPositionUsd)}
                  detail="CoinGecko-priced SPL holdings; excludes native SOL and may omit assets beyond the top 60"
                />
                <MetricCard label={`Unrealized PnL · ${period}`} value="Not reported" detail="No verified cost basis available" />
                <MetricCard label={`ROI · ${period}`} value="Not reported" detail="No verified cost basis available" />
                <MetricCard label={`Trading volume · ${period}`} value="Not reported" detail="No verified source metric available" />
              </div>

              {(metricsError || auditError) && (
                <div role="alert" className="rounded-md border border-terminal-warning/40 bg-terminal-warning/10 p-3 text-xs text-terminal-warning">
                  {metricsError && <p>Source metrics: {metricsError}</p>}
                  {auditError && <p>Portfolio estimate: {auditError}</p>}
                </div>
              )}
              {audit && (
                <p className="text-[11px] text-terminal-muted">
                  Portfolio estimate source: {audit.meta.dataSource}; {audit.summary.enrichedTokens} priced token positions, {audit.summary.unindexedTokens} unpriced positions in the scanned set. This is not a complete wallet balance.
                </p>
              )}

              <section className="terminal-panel p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="font-semibold text-terminal-text">Wallet-owned swaps</h3>
                    <p className="mt-1 text-xs text-terminal-muted">
                      Helius transactions are included only when token balance changes or transfers identify this wallet.
                    </p>
                  </div>
                  <span className="text-xs text-terminal-muted">
                    {activityMeta?.historyComplete
                      ? `History covered · ${period}`
                      : activityMeta?.hasMore
                        ? 'History may be truncated'
                        : activityMeta
                          ? 'Available history loaded'
                          : 'Waiting for activity data'}
                  </span>
                </div>
                {activityError && (
                  <p role="alert" className="mt-3 rounded border border-terminal-warning/40 bg-terminal-warning/10 p-3 text-xs text-terminal-warning">
                    {activityError}
                  </p>
                )}
                {activityLoading && <p className="mt-4 text-sm text-terminal-muted">Loading verified wallet activity…</p>}
                {!activityLoading && activities.length === 0 && !activityError && (
                  <p className="mt-4 text-sm text-terminal-muted">
                    No wallet-owned swaps were confirmed for this period. This does not imply zero trading activity.
                  </p>
                )}
                {activities.length > 0 && (
                  <div className="mt-4 divide-y divide-terminal-border/50">
                    {activities.slice(0, 30).map((activity) => (
                      <div key={activity.signature} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <p className="text-sm font-medium text-terminal-text">Swap</p>
                          <p className="mt-1 text-xs text-terminal-muted">
                            {activity.tokenMints.length > 0
                              ? activity.tokenMints.map((mint) => shortenAddress(mint, 4)).join(' · ')
                              : 'Token details not decoded'}
                          </p>
                        </div>
                        <div className="flex items-center gap-3 text-xs text-terminal-muted">
                          <time dateTime={new Date(activity.timestamp * 1000).toISOString()}>
                            {new Date(activity.timestamp * 1000).toLocaleString()}
                          </time>
                          <a
                            href={`https://solscan.io/tx/${activity.signature}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-terminal-success hover:underline"
                          >
                            Solscan
                          </a>
                        </div>
                      </div>
                    ))}
                    {activities.length > 30 && (
                      <p className="pt-3 text-xs text-terminal-muted">
                        Showing 30 of {activities.length.toLocaleString()} confirmed swaps.
                      </p>
                    )}
                  </div>
                )}
                {activityMeta && (
                  <p className="mt-3 text-[11px] text-terminal-muted">
                    Source: {activityMeta.source} · Retrieved {formatTimestamp(activityMeta.lastUpdated)} · {activityMeta.rawTransactions.toLocaleString()} source transactions scanned
                  </p>
                )}
              </section>

              <section className="terminal-panel p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="font-semibold text-terminal-text">Shared purchases</h3>
                    <p className="mt-1 text-xs text-terminal-muted">
                      Compares decoded token outputs owned by wallets on your local watchlist.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={detectOverlaps}
                    disabled={overlapsLoading || watchlist.length < 2}
                    className="terminal-button-secondary px-3 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {overlapsLoading ? 'Scanning…' : `Compare watchlist (${watchlist.length})`}
                  </button>
                </div>
                {overlapsError && <p role="alert" className="mt-3 text-xs text-terminal-warning">{overlapsError}</p>}
                {!overlapsError && watchlist.length < 2 && (
                  <p className="mt-3 text-xs text-terminal-muted">Add at least two wallets to your watchlist to compare activity.</p>
                )}
                {overlaps && (
                  <div className="mt-4 space-y-2">
                    {overlaps.overlaps.length === 0 ? (
                      <p className="text-sm text-terminal-muted">
                        No shared purchases were confirmed in the decoded transactions. Coverage: {overlaps.coverage.walletsWithDecodedPurchases} of {overlaps.coverage.walletsQueried} wallets had attributable purchases.
                      </p>
                    ) : overlaps.overlaps.map((overlap) => (
                      <div key={overlap.mint} className="flex flex-wrap items-center justify-between gap-2 rounded border border-terminal-border/60 bg-terminal-bg/40 p-3">
                        <a href={overlap.solscanUrl} target="_blank" rel="noreferrer" className="font-mono text-xs text-terminal-success hover:underline">
                          {shortenAddress(overlap.mint, 6)}
                        </a>
                        <span className="text-xs text-terminal-muted">
                          {overlap.wallets.length} watched wallets
                        </span>
                      </div>
                    ))}
                    <p className="text-[11px] text-terminal-muted">
                      Scanned {overlaps.coverage.rawTransactions.toLocaleString()} transactions; last updated {formatTimestamp(overlaps.lastUpdated)}.
                      {overlaps.coverage.walletsWithIncompleteHistory.length > 0
                        ? ` History was truncated for ${overlaps.coverage.walletsWithIncompleteHistory.length} wallet(s).`
                        : ''}
                    </p>
                  </div>
                )}
              </section>
            </>
          ) : (
            <div className="terminal-panel p-8 text-center text-sm text-terminal-muted">
              {walletsLoading ? 'Verifying candidate seed data…' : 'No verified seed wallets are available.'}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
