'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import SignInModal from '@/components/SignInModal';
import SmartMoneyPortfolio, { fetchSmartMoneyPortfolio, type Portfolio } from '@/components/SmartMoneyPortfolio';
import { ShimmeringText } from '@/components/bklit/shimmering-text';
import { SMART_MONEY_PERIODS, type SmartMoneyPeriod, type SubglowPeriodMetric, type VerifiedSmartMoneyWallet } from '@/lib/smartMoney';
import type { WalletProfileResponse } from '@/types/coingecko';
import { shortenAddress } from '@/lib/utils';
import { OrbLoader, PreloaderPanel } from '@/components/Preloader';

const WATCHLIST_STORAGE_KEY = 'smartMoneyWalletWatchlist:v1';
const PERIODS: SmartMoneyPeriod[] = ['24h', '7d', '30d', '90d'];
const KNOWN_TOKENS = new Map([
  ['So11111111111111111111111111111111111111112', 'SOL'],
  ['EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'USDC'],
]);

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
  id?: string;
  signature: string;
  timestamp: number;
  type: 'SWAP';
  tokenMints: string[];
  source: string | null;
  sent: Array<{ mint: string; amount: number | null }>;
  received: Array<{ mint: string; amount: number | null }>;
}

interface ActivityResponse {
  walletAddress: string;
  period: SmartMoneyPeriod;
  activities: WalletActivity[];
  rawTransactions: number;
  pagesFetched: number;
  hasMore: boolean;
  nextCursor: string | null;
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

async function getActivity(address: string, period: SmartMoneyPeriod, signal: AbortSignal, before?: string): Promise<ActivityResponse> {
  if (before?.startsWith('cg:')) return getCoinGeckoActivity(address, period, signal, before.slice(3));
  const query = new URLSearchParams({ period, mode: before ? 'page' : 'latest' });
  if (before) query.set('before', before);
  const response = await fetch(`/api/smart-money/wallets/${address}/activity?${query}`, { signal });
  const payload = await response.json();
  if (response.status === 503 && payload.needsApiKey && !before) return getCoinGeckoActivity(address, period, signal);
  if (!response.ok) throw new Error(getErrorMessage(payload, 'Could not load wallet activity.'));
  return payload;
}

async function getCoinGeckoActivity(address: string, period: SmartMoneyPeriod, signal: AbortSignal, before?: string): Promise<ActivityResponse> {
  const response = await fetch('/api/cg/wallet-profile', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ walletAddress: address, section: 'trades', tradeCursor: before }), signal,
  });
  if (!response.ok) throw new Error('Wallet swaps are temporarily unavailable.');
  const profile = await response.json() as WalletProfileResponse;
  const trades = profile.trades.data;
  if (!trades) throw new Error(profile.trades.error || 'CoinGecko wallet swaps are unavailable.');

  const cutoff = Date.now() / 1000 - SMART_MONEY_PERIODS[period];
  const leg = (mint: string, raw: string | null) => {
    if (!mint) return [];
    const amount = raw ? Number(raw) : NaN;
    return [{ mint, amount: amount >= 0 && Number.isFinite(amount) ? amount : null }];
  };
  const reachedCutoff = trades.trades.some((item) => Date.parse(item.blockTimestamp ?? '') / 1000 < cutoff);
  const activities = trades.trades.flatMap((item): WalletActivity[] => {
    const timestamp = Date.parse(item.blockTimestamp ?? '') / 1000;
    if (item.txFromAddress !== address || !item.txHash || !Number.isFinite(timestamp) || timestamp < cutoff || item.isAnomalous) return [];
    return [{
      id: item.id || undefined, signature: item.txHash, timestamp, type: 'SWAP', source: item.poolDex || null,
      tokenMints: [item.fromTokenAddress, item.toTokenAddress].filter(Boolean),
      sent: leg(item.fromTokenAddress, item.fromTokenAmount), received: leg(item.toTokenAddress, item.toTokenAmount),
    }];
  });
  const hasMore = Boolean(trades.nextCursor && trades.nextCursor !== before && !reachedCutoff);
  return {
    walletAddress: address, period, activities, rawTransactions: trades.trades.length, pagesFetched: 1,
    historyComplete: !hasMore, hasMore, nextCursor: hasMore ? `cg:${trades.nextCursor}` : null,
    source: 'CoinGecko Wallet Trades', lastUpdated: profile.trades.fetchedAt ?? profile.generatedAt,
  };
}

function mergeActivities(current: WalletActivity[], incoming: WalletActivity[]) {
  const byId = new Map(current.map((activity) => [activity.id || activity.signature, activity]));
  for (const activity of incoming) byId.set(activity.id || activity.signature, activity);
  return Array.from(byId.values())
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
  const { data: session, status } = useSession();
  const ownerId = session?.user?.id;
  const currentOwner = useRef(ownerId);
  const [wallets, setWallets] = useState<VerifiedSmartMoneyWallet[]>([]);
  const [selectedAddress, setSelectedAddress] = useState('');
  const [period, setPeriod] = useState<SmartMoneyPeriod>('7d');
  const [followState, setFollowState] = useState<{ owner: string; addresses: string[] } | null>(null);
  const watchlist = followState && followState.owner === ownerId ? followState.addresses : [];
  const [legacy, setLegacy] = useState<string[]>([]);
  const [followError, setFollowError] = useState<string | null>(null);
  const [savingFollow, setSavingFollow] = useState(false);
  const [followingOnly, setFollowingOnly] = useState(false);
  const [signInOpen, setSignInOpen] = useState(false);
  const closeSignIn = useCallback(() => setSignInOpen(false), []);
  const [walletsLoading, setWalletsLoading] = useState(true);
  const [walletsError, setWalletsError] = useState<string | null>(null);
  const [excludedCount, setExcludedCount] = useState(0);
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  const [rpcSource, setRpcSource] = useState('');
  const [metrics, setMetrics] = useState<MetricsResponse | null>(null);
  const [metricsLoading, setMetricsLoading] = useState(false);
  const [metricsError, setMetricsError] = useState<string | null>(null);
  const [audit, setAudit] = useState<Portfolio | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [activities, setActivities] = useState<WalletActivity[]>([]);
  const [tokenLabels, setTokenLabels] = useState<Record<string, string>>({});
  const [activityMeta, setActivityMeta] = useState<ActivityResponse | null>(null);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityError, setActivityError] = useState<string | null>(null);
  const [olderLoading, setOlderLoading] = useState(false);
  const [activityVersion, setActivityVersion] = useState(0);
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
          setLegacy(Array.from(new Set(parsed.filter((value): value is string => typeof value === 'string'))));
        }
      }
    } catch (error) {
      console.warn('Could not read the Smart Money watchlist from local storage', error);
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
      .finally(() => { if (!controller.signal.aborted) setWalletsLoading(false); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    currentOwner.current = ownerId;
    setFollowError(null);
    setSavingFollow(false);
    setOverlaps(null);
    if (!ownerId) {
      setFollowState(null);
      setFollowingOnly(false);
      return;
    }
    const controller = new AbortController();
    fetch('/api/smart-money/follows', { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Could not load followed wallets.');
        const payload = await response.json() as { addresses: string[] };
        if (!controller.signal.aborted) setFollowState({ owner: ownerId, addresses: payload.addresses });
      })
      .catch(() => { if (!controller.signal.aborted) setFollowError('Could not load followed wallets. Reload to retry.'); });
    return () => controller.abort();
  }, [ownerId]);

  const selectedWallet = useMemo(
    () => wallets.find((wallet) => wallet.address === selectedAddress) || null,
    [wallets, selectedAddress]
  );

  const query = search.trim().toLowerCase();
  const confirmedWatchlist = wallets.filter((wallet) => watchlist.includes(wallet.address));
  const importable = wallets.filter((wallet) => legacy.includes(wallet.address) && !watchlist.includes(wallet.address));
  const filteredWallets = (followingOnly ? confirmedWatchlist : wallets).filter((wallet) =>
    !query || `${wallet.name} ${wallet.csvName} ${wallet.address}`.toLowerCase().includes(query)
  );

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
        if (!controller.signal.aborted) setMetrics(payload);
      })
      .catch((error) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setMetricsError(error instanceof Error ? error.message : 'Unable to load source metrics');
      })
      .finally(() => { if (!controller.signal.aborted) setMetricsLoading(false); });

    fetchSmartMoneyPortfolio(selectedWallet.address, controller.signal)
      .then((portfolio) => { if (!controller.signal.aborted) setAudit(portfolio); })
      .catch((error) => {
        if (!controller.signal.aborted) setAuditError(error instanceof Error ? error.message : 'Unable to load holdings.');
      })
      .finally(() => { if (!controller.signal.aborted) setAuditLoading(false); });
    return () => controller.abort();
  }, [selectedWallet]);

  const activityAddress = selectedWallet?.address;
  const labelQuery = useMemo(() => {
    const mints = activities.slice(0, 30).flatMap((activity) => [
      ...activity.sent.map(({ mint }) => mint), ...activity.received.map(({ mint }) => mint), ...activity.tokenMints,
    ]);
    return [...new Set(mints.filter((mint) => !KNOWN_TOKENS.has(mint) && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)))].slice(0, 30).sort().join(',');
  }, [activities]);
  useEffect(() => {
    if (!labelQuery) return;
    const controller = new AbortController();
    fetch(`/api/smart-money/token-labels?mints=${encodeURIComponent(labelQuery)}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return;
        const payload = await response.json() as { labels: Record<string, string> };
        if (!controller.signal.aborted) setTokenLabels(payload.labels);
      })
      .catch(() => { /* Mint addresses remain available when labels cannot be loaded. */ });
    return () => controller.abort();
  }, [labelQuery]);
  useEffect(() => {
    if (!activityAddress) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    setActivities([]);
    setActivityMeta(null);
    setActivityLoading(true);
    setOlderLoading(false);
    setActivityError(null);

    async function update(initial: boolean) {
      try {
        const payload = await getActivity(activityAddress!, period, controller.signal);
        if (controller.signal.aborted) return;
        setActivities((current) => mergeActivities(current, payload.activities));
        setActivityMeta((current) => initial || !current ? payload : { ...current, lastUpdated: payload.lastUpdated });
        setActivityError(null);
      } catch (error) {
        if (!controller.signal.aborted) setActivityError(error instanceof Error ? error.message : 'Could not load wallet activity.');
      } finally {
        if (!controller.signal.aborted) {
          setActivityLoading(false);
          timer = setTimeout(() => { void update(false); }, 30_000);
        }
      }
    }
    void update(true);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [activityAddress, period, activityVersion]);

  const loadOlder = async () => {
    if (!activityAddress || !activityMeta?.nextCursor || olderLoading) return;
    setOlderLoading(true);
    setActivityError(null);
    const key = `${activityAddress}:${period}:${activityVersion}`;
    try {
      const payload = await getActivity(activityAddress, period, AbortSignal.timeout(12_000), activityMeta.nextCursor);
      if (activitySelection.current !== key) return;
      setActivities((current) => mergeActivities(current, payload.activities));
      setActivityMeta((current) => ({ ...payload, rawTransactions: (current?.rawTransactions ?? 0) + payload.rawTransactions, pagesFetched: (current?.pagesFetched ?? 0) + 1 }));
    } catch (error) {
      if (activitySelection.current === key) setActivityError(error instanceof Error ? error.message : 'Could not load older swaps.');
    } finally {
      if (activitySelection.current === key) setOlderLoading(false);
    }
  };
  const activitySelection = useRef('');
  useEffect(() => {
    activitySelection.current = `${activityAddress}:${period}:${activityVersion}`;
    return () => { activitySelection.current = ''; };
  }, [activityAddress, period, activityVersion]);

  const saveFollows = async (addresses: string[], following: boolean) => {
    if (!ownerId) { setSignInOpen(true); return; }
    if (savingFollow) return;
    setSavingFollow(true);
    setFollowError(null);
    setOverlaps(null);
    setOverlapsError(null);
    try {
      const response = await fetch('/api/smart-money/follows', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ addresses, following, expectedUserId: ownerId }),
      });
      if (currentOwner.current !== ownerId) return;
      if (response.status === 401) setSignInOpen(true);
      const payload = await response.json();
      if (!response.ok) throw new Error(getErrorMessage(payload, 'Unable to save followed wallets.'));
      setFollowState({ owner: ownerId, addresses: payload.addresses });
    } catch (error) {
      if (currentOwner.current === ownerId) setFollowError(error instanceof Error ? error.message : 'Unable to save followed wallets.');
    } finally {
      if (currentOwner.current === ownerId) setSavingFollow(false);
    }
  };

  const toggleWatchlist = (address: string) => {
    const following = !watchlist.includes(address);
    if (following) setSelectedAddress(address);
    void saveFollows([address], following);
  };

  const overlapRequest = useRef<AbortController>();
  const followedKey = confirmedWatchlist.map(w => w.address).join(',');
  useEffect(() => {
    setOverlaps(null);
    setOverlapsError(null);
    setOverlapsLoading(false);
    return () => overlapRequest.current?.abort();
  }, [ownerId, followedKey, period]);

  const detectOverlaps = async () => {
    if (confirmedWatchlist.length < 2) {
      setOverlapsError('Add at least two wallets to your watchlist to compare purchases.');
      return;
    }
    const controller = new AbortController();
    overlapRequest.current = controller;
    setOverlapsLoading(true);
    setOverlapsError(null);
    setOverlaps(null);
    try {
      const response = await fetch('/api/smart-money/overlaps', {
        signal: controller.signal,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ walletAddresses: confirmedWatchlist.map(({ address }) => address), period }),
      });
      const payload = (await response.json()) as OverlapResponse & { error?: string };
      if (!response.ok) throw new Error(payload.error || 'Unable to compare wallet purchases');
      if (!controller.signal.aborted) setOverlaps(payload);
    } catch (error) {
      if (!controller.signal.aborted) setOverlapsError(error instanceof Error ? error.message : 'Unable to compare wallet purchases');
    } finally {
      if (!controller.signal.aborted) setOverlapsLoading(false);
    }
  };

  const selectedMetrics = metrics?.periods[period];
  const followingCount = confirmedWatchlist.length;
  const names = new Map([
    ...Object.entries(tokenLabels),
    ...(audit?.holdings ?? []).map(({ mint, label }) => [mint, label] as const),
    ...KNOWN_TOKENS,
  ]);
  const tokenLink = ({ mint, amount }: { mint: string; amount: number | null }) => (
    <Link key={mint} href={`/tokens/${mint}`} title={mint} className="text-terminal-link hover:underline">
      {amount !== null && `${amount.toLocaleString('en-US', { maximumSignificantDigits: 6 })} `}{names.get(mint) ?? shortenAddress(mint, 4)}
    </Link>
  );
  const isWatched = (address: string) => watchlist.includes(address);

  return (
    <section className="space-y-4 pb-16">
      <SignInModal open={signInOpen} onClose={closeSignIn} />
      {followError && <p role="alert" className="rounded-md border border-terminal-warning/40 p-3 text-sm text-terminal-warning">{followError}</p>}
      {walletsError && (
        <div role="alert" className="rounded-md border border-terminal-danger/40 bg-terminal-danger/10 p-4 text-sm text-terminal-danger">
          Could not verify the candidate list: {walletsError}. No unverified candidates are shown.
        </div>
      )}

      {!walletsLoading && !walletsError && (
        <p className="text-xs text-terminal-muted">{wallets.length} of {wallets.length + excludedCount} wallets checked · {rpcSource || 'Solana RPC'} + Subglow · {formatTimestamp(checkedAt)}</p>
      )}

      <div className="grid items-start gap-5 xl:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="terminal-panel overflow-hidden">
          <div className="space-y-3 border-b border-terminal-border/60 p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold text-terminal-text">Wallets</h2>
              <span className="rounded bg-terminal-bg px-2 py-1 text-xs font-mono text-terminal-muted">{wallets.length}</span>
            </div>
            <div className="flex gap-2" role="group" aria-label="Wallet directory filter">
              <button type="button" aria-pressed={!followingOnly} onClick={() => setFollowingOnly(false)} className="terminal-button-secondary px-3 py-1.5 text-xs">All wallets</button>
              <button type="button" aria-pressed={followingOnly} onClick={() => {
                if (!ownerId) { setSignInOpen(true); return; }
                setFollowingOnly(true);
                if (confirmedWatchlist.length && !watchlist.includes(selectedAddress)) setSelectedAddress(confirmedWatchlist[0].address);
              }} className="terminal-button-secondary px-3 py-1.5 text-xs">Following {ownerId ? `(${followingCount})` : ''}</button>
            </div>
            {ownerId && followState?.owner === ownerId && importable.length > 0 && (
              <button type="button" disabled={savingFollow} onClick={() => void saveFollows(importable.map(({ address }) => address), true)} className="text-left text-xs text-terminal-link hover:underline">Import {importable.length} saved from this browser</button>
            )}
            <input
              aria-label="Search wallets"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search name or address"
              className="w-full rounded-md border border-terminal-border bg-terminal-bg px-3 py-2 text-sm text-terminal-text outline-none focus:border-terminal-success"
            />
          </div>
          <div className="max-h-60 space-y-1 overflow-y-auto p-2 xl:max-h-[670px]">
            {walletsLoading && (
              <div className="p-3 space-y-3">
                <OrbLoader state="connecting" size={20} label="Verifying seed candidates…" />
                <div className="space-y-2">
                  {Array.from({ length: 5 }).map((_, idx) => (
                    <div key={idx} className="flex items-center gap-3 rounded-md p-2">
                      <span className="tm-skeleton h-10 w-10 shrink-0 rounded-full" />
                      <div className="flex-1 space-y-1.5">
                        <span className="tm-skeleton block h-3.5 w-28 rounded" />
                        <span className="tm-skeleton block h-2.5 w-20 rounded" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {!walletsLoading && filteredWallets.length === 0 && (
              <p className="p-3 text-sm text-terminal-muted">{followingOnly && !query ? 'You are not following any wallets yet.' : 'No confirmed wallets match this search.'}</p>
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
                  disabled={status === 'loading' || savingFollow || Boolean(ownerId && followState?.owner !== ownerId)}
                  aria-label={`${isWatched(wallet.address) ? 'Unfollow' : ownerId ? 'Follow' : 'Sign in to follow'} ${wallet.name}`}
                  aria-pressed={isWatched(wallet.address)}
                  className={`rounded border px-2 py-1 text-xs ${
                    isWatched(wallet.address)
                      ? 'border-terminal-success/50 text-terminal-success'
                      : 'border-terminal-border text-terminal-muted hover:text-terminal-text'
                  }`}
                >
                  {isWatched(wallet.address) ? 'Following' : 'Follow'}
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
                    disabled={status === 'loading' || savingFollow || Boolean(ownerId && followState?.owner !== ownerId)}
                    className="terminal-button-secondary shrink-0 px-3 py-2 text-xs"
                  >
                    {!ownerId ? 'Sign in to follow' : isWatched(selectedWallet.address) ? 'Unfollow wallet' : 'Follow wallet'}
                  </button>
                </div>
                <div className="mt-4 flex flex-wrap gap-2 text-xs">
                  <a className="terminal-button-secondary px-3 py-2" href={selectedWallet.twitterUrl} target="_blank" rel="noreferrer">X profile</a>
                  <a className="terminal-button-secondary px-3 py-2" href={selectedWallet.kolscanUrl} target="_blank" rel="noreferrer">Kolscan</a>
                  <a className="terminal-button-secondary px-3 py-2" href={selectedWallet.subglowUrl} target="_blank" rel="noreferrer">Subglow</a>
                  <a className="terminal-button-secondary px-3 py-2" href={selectedWallet.solscanUrl} target="_blank" rel="noreferrer">Solscan</a>
                </div>
              </article>

              <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(235px,1fr)]">
                <section className="terminal-panel min-w-0 p-4 sm:p-5" aria-labelledby="smart-money-activity">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 id="smart-money-activity" className="font-semibold text-terminal-text">Latest wallet moves</h3>
                      <p className="mt-1 text-xs text-terminal-muted">Directions and amounts are shown when the source identifies this wallet’s swap.</p>
                    </div>
                    <div className="flex flex-wrap gap-1" role="group" aria-label="Activity period">
                      {PERIODS.map((item) => (
                        <button key={item} type="button" aria-pressed={period === item} onClick={() => setPeriod(item)} className={`rounded px-2 py-1 text-xs ${period === item ? 'bg-terminal-tint text-terminal-accent' : 'text-terminal-muted'}`}>{item}</button>
                      ))}
                    </div>
                  </div>
                  {activityError && (
                    <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-terminal-warning" role="alert">
                      {activityError}
                      <button type="button" className="underline" onClick={() => setActivityVersion((value) => value + 1)}>Retry</button>
                    </div>
                  )}
                  {activityLoading && <div className="mt-4"><PreloaderPanel title="Finding recent swaps" variant="table" rows={3} beam={false} /></div>}
                  {!activityLoading && !activityError && !activities.length && (
                    <p className="mt-4 text-sm text-terminal-muted">No wallet-owned swaps were decoded in the transactions scanned.</p>
                  )}
                  <ol className="mt-3 max-h-[540px] divide-y divide-terminal-border/60 overflow-y-auto">
                    {activities.map((activity) => (
                      <li key={activity.id || activity.signature} className="py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-terminal-text">Swap{activity.source && activity.source !== 'UNKNOWN' ? ` · ${activity.source.replaceAll('_', ' ')}` : ''}</span>
                          <time className="text-terminal-muted" dateTime={new Date(activity.timestamp * 1000).toISOString()}>{formatTimestamp(activity.timestamp * 1000)}</time>
                        </div>
                        {activity.sent.length > 0 || activity.received.length > 0 ? (
                          <div className="mt-2 grid grid-cols-2 gap-3 text-xs">
                            <div className="min-w-0"><span className="text-terminal-muted">Sent ↗</span><div className="flex flex-wrap gap-x-2">{activity.sent.length ? activity.sent.map(tokenLink) : 'Unknown'}</div></div>
                            <div className="min-w-0"><span className="text-terminal-muted">Received ↙</span><div className="flex flex-wrap gap-x-2">{activity.received.length ? activity.received.map(tokenLink) : 'Unknown'}</div></div>
                          </div>
                        ) : (
                          <div className="mt-2 flex flex-wrap gap-x-2 text-xs text-terminal-muted">{activity.tokenMints.map((mint) => tokenLink({ mint, amount: null }))} · Direction unavailable</div>
                        )}
                        <a href={`https://solscan.io/tx/${activity.signature}`} target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs text-terminal-link hover:underline">View transaction ↗</a>
                      </li>
                    ))}
                  </ol>
                  {activityMeta && <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-terminal-muted">
                    {activityMeta.nextCursor && activityMeta.pagesFetched < 10 && <button type="button" className="terminal-button-secondary px-3 py-1.5" disabled={olderLoading} onClick={() => void loadOlder()}>{olderLoading ? 'Loading…' : 'Load older swaps'}</button>}
                    <span>{activityMeta.rawTransactions} transactions scanned · Checked {formatTimestamp(activityMeta.lastUpdated)} · {activityMeta.source.startsWith('Helius') ? 'Helius' : activityMeta.source}</span>
                    {activityMeta.hasMore && activityMeta.pagesFetched >= 10 && <span>Scan limit reached.</span>}
                  </div>}
                </section>
                <SmartMoneyPortfolio portfolio={audit} loading={auditLoading} error={auditError} />
              </div>
              <details className="terminal-panel p-4 sm:p-5">
                <summary className="cursor-pointer font-semibold text-terminal-text">Reported performance · {period}</summary>
                {metricsLoading && <div role="status" className="mt-3"><ShimmeringText text="Loading source metrics…" className="text-sm [--color:rgb(var(--tm-secondary))] [--shimmering-color:var(--bright)]" /></div>}
                {metricsError && <p role="status" className="mt-3 text-xs text-terminal-warning">{metricsError}</p>}
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <MetricCard label={`Realized PnL · ${period}`} value={formatUsd(selectedMetrics?.realizedPnlUsd)} detail={selectedMetrics?.realizedPnlSol != null ? formatSol(selectedMetrics.realizedPnlSol) : undefined} />
                  <MetricCard label={`Trades · ${period}`} value={selectedMetrics?.trades?.toLocaleString('en-US') ?? 'Not reported'} />
                  <MetricCard label="Win rate · 30d leaderboard" value={metrics?.winRate != null ? `${metrics.winRate}%` : 'Not reported'} />
                </div>
                <p className="mt-3 text-xs text-terminal-muted">Subglow / Kolscan · {formatTimestamp(metrics?.lastUpdated)}. ROI and unrealized PnL require a reliable cost basis.</p>
              </details>

              <section className="terminal-panel p-5" aria-label="Shared purchases">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="font-semibold text-terminal-text">Shared purchases · {period}</h3>
                    <p className="mt-1 text-xs text-terminal-muted">
                      Helius · Shared swap receipts among 2–20 followed wallets. Up to 300 transactions per wallet.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={detectOverlaps}
                    disabled={overlapsLoading || savingFollow || followingCount < 2 || followingCount > 20}
                    className="terminal-button-secondary px-3 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-50 inline-flex items-center gap-1.5"
                  >
                    {overlapsLoading ? <OrbLoader state="solving" size={20} label="Scanning…" /> : `Compare followed wallets (${followingCount})`}
                  </button>
                </div>
                {followingCount > 20 && <p className="text-xs text-terminal-warning">Comparison supports up to 20 wallets.</p>}
                {overlapsError && <p role="alert" className="mt-3 text-xs text-terminal-warning">{overlapsError}</p>}
                {!overlapsError && followingCount < 2 && (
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
                          {overlap.wallets.length} wallets · {overlap.wallets.map(address =>
                            wallets.find(w => w.address === address)?.name ?? shortenAddress(address)).join(', ')}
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
