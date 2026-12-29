'use client';

import MintBadge from './MintBadge';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  SlippageRiskLevel,
  WalletAuditResponse,
  WalletProfileResponse,
  WalletSnapshotMap,
  WalletTokenAuditItem,
} from '@/types/coingecko';
import { shortenAddress, validateSolanaAddress } from '@/lib/utils';
import { OrbLoader, PreloaderPanel } from '@/components/Preloader';

interface WalletRadarProps {
  connectedAddress: string | null;
  walletName?: string | null;
  isDemoMode: boolean;
  initialTokenAddress?: string | null;
  initialWalletAddress?: string | null;
  onConnectWallet: () => void;
  onDisconnectWallet: () => void;
  onActivateDemo: () => void;
  onSelectToken?: (tokenAddress: string) => void;
}

type SortKey = 'risk' | 'value' | 'liquidity' | 'netflow';
type AuditMode = 'token' | 'wallet';
type WalletDataTab = 'overview' | 'balances' | 'trades' | 'transfers' | 'pnl';

const SNAPSHOT_STORAGE_PREFIX = 'walletAuditSnapshot:';
const SAMPLE_TOKENS = [
  {
    label: '$TMR',
    mint: 'AUJgYtx8hif6tWxd79hGdwiitKMxsVRrSpz8hT4uBAGS',
  },
  {
    label: 'JUP',
    mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
  },
  {
    label: 'BONK',
    mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
  },
  {
    label: 'PYTH',
    mint: 'HZ1JovNiVvRoW89o5b9CknFZqUu8XQ3S4P5Qqg9JhVNs',
  },
];

const SAMPLE_WALLETS = [
  {
    label: 'Demo Wallet',
    address: 'vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg',
  },
  {
    label: 'Active Trader',
    address: 'kUMEKAPv1rd2TtnxsJrTvtZ6LDdjK7bmKFF8HzwYi95',
  },
  {
    label: 'Multi-Asset Wallet',
    address: '7UhjbynicBP8rqcobwsAJDfRMjwgHSgdxcYNJmLwxfms',
  },
];

function formatUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  if (value >= 1) return `$${value.toFixed(2)}`;
  if (value > 0) return `$${value.toFixed(4)}`;
  return '$0.00';
}

function formatAmount(amount: number): string {
  if (!Number.isFinite(amount)) return '0';
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(2)}M`;
  if (amount >= 1_000) return amount.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (amount >= 1) return amount.toLocaleString('en-US', { maximumFractionDigits: 4 });
  return amount.toLocaleString('en-US', { maximumFractionDigits: 6 });
}

function formatUsdString(value: string | null | undefined): string {
  if (value === null || value === undefined) return '—';
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return '—';
  const absolute = Math.abs(parsed);
  const formatted =
    absolute >= 1_000_000
      ? `$${(absolute / 1_000_000).toFixed(2)}M`
      : absolute >= 1_000
        ? `$${(absolute / 1_000).toFixed(2)}K`
        : `$${absolute.toFixed(2)}`;
  return parsed < 0 ? `-${formatted}` : formatted;
}

function getSlippageBadge(risk: SlippageRiskLevel) {
  switch (risk) {
    case 'HIGH':
      return {
        label: 'High Slippage Risk',
        classes: 'bg-terminal-danger/15 text-terminal-danger border-terminal-danger/40',
      };
    case 'MODERATE':
      return {
        label: 'Moderate Slippage',
        classes: 'bg-terminal-warning/15 text-terminal-warning border-terminal-warning/40',
      };
    case 'LOW':
      return {
        label: 'Healthy Liquidity',
        classes: 'bg-terminal-success/15 text-terminal-success border-terminal-success/40',
      };
    default:
      return {
        label: 'Unindexed / Low Liq',
        classes: 'bg-terminal-bg text-terminal-muted border-terminal-border',
      };
  }
}

export default function WalletRadar({
  connectedAddress,
  walletName,
  isDemoMode,
  initialTokenAddress,
  initialWalletAddress,
  onConnectWallet,
  onDisconnectWallet,
  onActivateDemo,
  onSelectToken,
}: WalletRadarProps) {
  const [auditMode, setAuditMode] = useState<AuditMode>(
    initialTokenAddress && !initialWalletAddress && !isDemoMode && !connectedAddress ? 'token' : 'wallet'
  );
  const [manualWalletInput, setManualWalletInput] = useState(initialWalletAddress || '');
  const [scannedManualWallet, setScannedManualWallet] = useState<string | null>(initialWalletAddress || null);

  const [tokenMintInput, setTokenMintInput] = useState(initialTokenAddress || '');
  const [simulatedUsdInput, setSimulatedUsdInput] = useState('500');
  const [activeTokenTarget, setActiveTokenTarget] = useState<string | null>(
    initialTokenAddress || null
  );
  const [activeSimulatedUsd, setActiveSimulatedUsd] = useState<number>(500);

  const [audit, setAudit] = useState<WalletAuditResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMoreAudit, setIsLoadingMoreAudit] = useState(false);
  const auditRef = useRef<WalletAuditResponse | null>(null);
  const auditRequestSequence = useRef(0);
  auditRef.current = audit;
  const [error, setError] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<SortKey>('risk');
  const [hideUnindexed, setHideUnindexed] = useState(false);
  const [walletDataTab, setWalletDataTab] =
    useState<WalletDataTab>('overview');
  const [walletProfile, setWalletProfile] =
    useState<WalletProfileResponse | null>(null);
  const [walletProfileLoading, setWalletProfileLoading] = useState(false);
  const [walletPageLoading, setWalletPageLoading] = useState(false);
  const [walletPageError, setWalletPageError] = useState<string | null>(null);
  const walletPageRequest = useRef<AbortController | null>(null);
  const [balancePage, setBalancePage] = useState(1);
  const [pnlPage, setPnlPage] = useState(1);
  const [profileRevision, setProfileRevision] = useState(0);

  // A manually pasted read-only address is an explicit user choice and must
  // take precedence over an already connected wallet.
  const effectiveWalletAddress = isDemoMode
    ? null
    : scannedManualWallet || connectedAddress;

  const runWalletAuditRequest = useCallback(
    async (refresh = false, append = false) => {
      if (!isDemoMode && !effectiveWalletAddress) {
        setAudit(null);
        return;
      }

      const requestId = ++auditRequestSequence.current;
      const offset = append ? auditRef.current?.meta.nextOffset : 0;
      if (offset === null || offset === undefined) return;
      if (append) setIsLoadingMoreAudit(true); else setIsLoading(true);
      setError(null);

      try {
        let previousSnapshot: WalletSnapshotMap = {};
        if (typeof window !== 'undefined') {
          const storageKey = `${SNAPSHOT_STORAGE_PREFIX}${
            isDemoMode ? 'demo' : effectiveWalletAddress
          }`;
          const saved = localStorage.getItem(storageKey);
          if (saved) {
            try {
              previousSnapshot = JSON.parse(saved);
            } catch {
              previousSnapshot = {};
            }
          }
        }

        const res = await fetch('/api/cg/wallet-audit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            walletAddress: isDemoMode ? undefined : effectiveWalletAddress,
            demo: isDemoMode,
            previousSnapshot,
            refresh,
            offset,
          }),
        });

        const payload = (await res.json()) as WalletAuditResponse & {
          error?: string;
          isTokenMint?: boolean;
          tokenAddress?: string;
        };
        if (requestId !== auditRequestSequence.current) return;
        if (!res.ok) {
          if (payload?.isTokenMint && payload?.tokenAddress) {
            setScannedManualWallet(null);
            setTokenMintInput(payload.tokenAddress);
            setActiveTokenTarget(payload.tokenAddress);
            setAuditMode('token');
            return;
          }
          throw new Error(payload?.error || 'Failed to audit wallet');
        }

        setAudit((previous) => {
          if (!append || !previous || previous.walletAddress !== payload.walletAddress) return payload;
          const seen = new Set(previous.tokens.map((item) => item.mint));
          const added = payload.tokens.filter((item) => !seen.has(item.mint));
          const combined = [...previous.tokens, ...added];
          return { ...payload, tokens: combined,
            summary: { totalSplAccounts: payload.summary.totalSplAccounts,
              enrichedTokens: combined.filter((item) => item.availability.indexed).length,
              unindexedTokens: combined.filter((item) => !item.availability.indexed).length,
              totalPositionUsd: previous.summary.totalPositionUsd + added.reduce((sum, item) => sum + item.positionUsd, 0),
              highSlippageCount: previous.summary.highSlippageCount + added.filter((item) => item.slippageRisk === 'HIGH').length,
              newPoolAlertCount: previous.summary.newPoolAlertCount + added.filter((item) => item.migration.hasNewPoolAlert).length,
              liquidityMigrationCount: previous.summary.liquidityMigrationCount + added.filter((item) => item.migration.hasLiquidityMigration).length,
              coingeckoListedCount: previous.summary.coingeckoListedCount + added.filter((item) => item.coingeckoListed).length },
            meta: { ...payload.meta, holdingsAudited: previous.tokens.length + added.length } };
        });

        if (typeof window !== 'undefined' && payload.snapshotToSave) {
          const storageKey = `${SNAPSHOT_STORAGE_PREFIX}${
            isDemoMode ? 'demo' : payload.walletAddress
          }`;
          localStorage.setItem(storageKey, JSON.stringify(append ? { ...previousSnapshot, ...payload.snapshotToSave } : payload.snapshotToSave));
        }
      } catch (err) {
        if (requestId === auditRequestSequence.current) setError(err instanceof Error ? err.message : 'Failed to audit wallet');
      } finally {
        if (requestId === auditRequestSequence.current) { setIsLoading(false); setIsLoadingMoreAudit(false); }
      }
    },
    [effectiveWalletAddress, isDemoMode]
  );

  const runTokenAuditRequest = useCallback(
    async (mintAddress: string, positionUsd: number, refresh = false) => {
      if (!validateSolanaAddress(mintAddress)) {
        setError('Please enter a valid Solana token mint address (base58).');
        return;
      }

      setIsLoading(true);
      setError(null);

      try {
        let previousSnapshot: WalletSnapshotMap = {};
        if (typeof window !== 'undefined') {
          const saved = localStorage.getItem(`${SNAPSHOT_STORAGE_PREFIX}token:${mintAddress}`);
          if (saved) {
            try {
              previousSnapshot = JSON.parse(saved);
            } catch {
              previousSnapshot = {};
            }
          }
        }

        const res = await fetch('/api/cg/token-audit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tokenAddress: mintAddress,
            simulatedPositionUsd: positionUsd,
            previousSnapshot,
            refresh,
          }),
        });

        const payload = (await res.json()) as WalletAuditResponse & { error?: string };
        if (!res.ok) {
          throw new Error(payload?.error || 'Failed to audit token');
        }

        setAudit(payload);

        if (typeof window !== 'undefined' && payload.snapshotToSave) {
          localStorage.setItem(
            `${SNAPSHOT_STORAGE_PREFIX}token:${mintAddress}`,
            JSON.stringify(payload.snapshotToSave)
          );
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to audit token');
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (initialTokenAddress) {
      setTokenMintInput(initialTokenAddress);
      setActiveTokenTarget(initialTokenAddress);
      setAuditMode('token');
    }
  }, [initialTokenAddress]);

  useEffect(() => {
    if (initialWalletAddress) {
      setManualWalletInput(initialWalletAddress);
      setScannedManualWallet(initialWalletAddress);
      setAuditMode('wallet');
    }
  }, [initialWalletAddress]);

  useEffect(() => {
    if (isDemoMode || connectedAddress) {
      setAuditMode('wallet');
    }
  }, [isDemoMode, connectedAddress]);

  useEffect(() => {
    if (auditMode === 'wallet') {
      if (isDemoMode || effectiveWalletAddress) {
        runWalletAuditRequest(false);
      } else {
        setAudit(null);
      }
    } else if (auditMode === 'token') {
      if (activeTokenTarget) {
        runTokenAuditRequest(activeTokenTarget, activeSimulatedUsd, false);
      } else {
        setAudit(null);
      }
    }
    return () => { auditRequestSequence.current++; };
  }, [
    auditMode,
    isDemoMode,
    effectiveWalletAddress,
    activeTokenTarget,
    activeSimulatedUsd,
    runWalletAuditRequest,
    runTokenAuditRequest,
  ]);

  useEffect(() => {
    if (auditMode !== 'wallet' || (!isDemoMode && !effectiveWalletAddress)) {
      setWalletProfile(null);
      return;
    }

    const controller = new AbortController();
    setWalletProfile(null);
    setWalletPageError(null);
    setWalletPageLoading(false);
    setBalancePage(1);
    setPnlPage(1);
    setWalletProfileLoading(true);
    fetch('/api/cg/wallet-profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        demo: isDemoMode,
        walletAddress: isDemoMode ? undefined : effectiveWalletAddress,
        refresh: profileRevision > 0,
      }),
      signal: controller.signal,
      cache: 'no-store',
    })
      .then(async (response) => {
        const payload = (await response.json()) as
          WalletProfileResponse & { error?: string };
        if (!response.ok) {
          throw new Error(payload.error || 'Unable to load CoinGecko wallet data');
        }
        setWalletProfile(payload);
      })
      .catch((fetchError) => {
        if (fetchError instanceof DOMException && fetchError.name === 'AbortError') return;
        setWalletProfile({
          walletAddress: isDemoMode ? 'demo' : effectiveWalletAddress || '',
          isDemo: isDemoMode,
          dataSource: 'unavailable',
          generatedAt: Date.now(),
          balances: {
            data: null,
            status: 'unavailable',
            error: fetchError instanceof Error ? fetchError.message : 'Unable to load balances',
            httpStatus: null,
          },
          trades: {
            data: null,
            status: 'unavailable',
            error: fetchError instanceof Error ? fetchError.message : 'Unable to load trades',
            httpStatus: null,
          },
          transfers: {
            data: null,
            status: 'unavailable',
            error: fetchError instanceof Error ? fetchError.message : 'Unable to load transfers',
            httpStatus: null,
          },
          pnl: {
            data: null,
            status: 'unavailable',
            error: fetchError instanceof Error ? fetchError.message : 'Unable to load PnL',
            httpStatus: null,
          },
        });
      })
      .finally(() => { if (!controller.signal.aborted) setWalletProfileLoading(false); });

    return () => { controller.abort(); walletPageRequest.current?.abort(); };
  }, [auditMode, isDemoMode, effectiveWalletAddress, profileRevision]);

  const loadWalletPage = async (section: 'balances' | 'trades' | 'transfers' | 'pnl') => {
    const cursor = section === 'trades' || section === 'transfers' ? walletProfile?.[section].data?.nextCursor : null;
    if (((section === 'trades' || section === 'transfers') && !cursor) || walletPageLoading) return;
    const controller = new AbortController();
    walletPageRequest.current = controller;
    setWalletPageLoading(true);
    setWalletPageError(null);
    try {
      const response = await fetch('/api/cg/wallet-profile', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store', signal: controller.signal,
        body: JSON.stringify({ demo: isDemoMode, walletAddress: effectiveWalletAddress, section,
          ...(section === 'trades' ? { tradeCursor: cursor } : section === 'transfers' ? { transferCursor: cursor } : section === 'balances' ? { balancePage: balancePage + 1 } : { pnlPage: pnlPage + 1 }) }),
      });
      const next = await response.json() as WalletProfileResponse & { error?: string };
      if (!response.ok) throw new Error(next.error || 'Unable to load the next page');
      const endpoint = next[section];
      if (endpoint.status !== 'ready' || !endpoint.data) throw new Error(endpoint.error || 'CoinGecko page unavailable');
      if (controller.signal.aborted) return;
      if (section === 'balances' && !next.balances.data?.balances.length || section === 'pnl' && !next.pnl.data?.tokenStats.length) throw new Error('CoinGecko returned no more records for the reported total.');
      if (section === 'trades' && next.trades.data?.nextCursor === cursor || section === 'transfers' && next.transfers.data?.nextCursor === cursor) throw new Error('CoinGecko did not advance the pagination cursor.');
      setWalletProfile((previous) => {
        if (!previous || previous.walletAddress !== next.walletAddress) return previous;
        if (section === 'balances' && previous.balances.data && next.balances.data) {
          const seen = new Set(previous.balances.data.balances.map((item) => `${item.network}:${item.address}`));
          return { ...previous, balances: { ...next.balances, data: { ...next.balances.data,
            balances: [...previous.balances.data.balances, ...next.balances.data.balances.filter((item) => !seen.has(`${item.network}:${item.address}`))] } } };
        }
        if (section === 'pnl' && previous.pnl.data && next.pnl.data) {
          const seen = new Set(previous.pnl.data.tokenStats.map((item) => `${item.network}:${item.address}`));
          return { ...previous, pnl: { ...next.pnl, data: { ...next.pnl.data,
            tokenStats: [...previous.pnl.data.tokenStats, ...next.pnl.data.tokenStats.filter((item) => !seen.has(`${item.network}:${item.address}`))] } } };
        }
        if (section === 'trades' && previous.trades.data && next.trades.data) {
          const seen = new Set(previous.trades.data.trades.map((item) => item.id));
          return { ...previous, trades: { ...next.trades, data: { ...next.trades.data,
            trades: [...previous.trades.data.trades, ...next.trades.data.trades.filter((item) => !seen.has(item.id))] } } };
        }
        if (section === 'transfers' && previous.transfers.data && next.transfers.data) {
          const seen = new Set(previous.transfers.data.transfers.map((item) => item.id));
          return { ...previous, transfers: { ...next.transfers, data: { ...next.transfers.data,
            transfers: [...previous.transfers.data.transfers, ...next.transfers.data.transfers.filter((item) => !seen.has(item.id))] } } };
        }
        return previous;
      });
      if (section === 'balances') setBalancePage((page) => page + 1);
      if (section === 'pnl') setPnlPage((page) => page + 1);
    } catch (error) {
      if (!controller.signal.aborted) setWalletPageError(error instanceof Error ? error.message : 'Unable to load the next page');
    } finally {
      if (!controller.signal.aborted) setWalletPageLoading(false);
    }
  };

  const handleManualWalletSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualWalletInput.trim();
    if (!validateSolanaAddress(trimmed)) {
      setError('Please enter a valid Solana wallet address.');
      return;
    }
    setError(null);
    if (isDemoMode) {
      onDisconnectWallet();
    }
    setScannedManualWallet(trimmed);
    setAuditMode('wallet');
  };

  const handleTokenAuditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = tokenMintInput.trim();
    if (!validateSolanaAddress(trimmed)) {
      setError('Please enter a valid Solana token mint address.');
      return;
    }
    const parsedUsd = Number(simulatedUsdInput);
    if (!Number.isFinite(parsedUsd) || parsedUsd < 0 || parsedUsd > 10_000_000) {
      setError('Test trade size must be between $0 and $10,000,000.');
      return;
    }
    setError(null);
    setActiveSimulatedUsd(
      parsedUsd
    );
    setActiveTokenTarget(trimmed);
    setAuditMode('token');
  };

  const handleSampleTokenClick = (mint: string) => {
    const parsedUsd = Number(simulatedUsdInput);
    if (!Number.isFinite(parsedUsd) || parsedUsd < 0 || parsedUsd > 10_000_000) {
      setError('Test trade size must be between $0 and $10,000,000.');
      return;
    }
    setError(null);
    setTokenMintInput(mint);
    setActiveSimulatedUsd(
      parsedUsd
    );
    setActiveTokenTarget(mint);
    setAuditMode('token');
  };

  const handleSampleWalletClick = (address: string) => {
    setError(null);
    if (isDemoMode) {
      onDisconnectWallet();
    }
    setManualWalletInput(address);
    setScannedManualWallet(address);
    setAuditMode('wallet');
  };

  const sortedTokens = useMemo(() => {
    if (!audit) return [];
    const list = hideUnindexed
      ? audit.tokens.filter((t) => t.totalReserveInUsd > 0 || t.pools.length > 0)
      : [...audit.tokens];

    return list.sort((a: WalletTokenAuditItem, b: WalletTokenAuditItem) => {
      switch (sortBy) {
        case 'value':
          return b.positionUsd - a.positionUsd;
        case 'liquidity':
          return b.totalReserveInUsd - a.totalReserveInUsd;
        case 'netflow':
          return b.netFlow24h.buyRatioPct - a.netFlow24h.buyRatioPct;
        case 'risk':
        default:
          if (b.riskScore !== a.riskScore) return b.riskScore - a.riskScore;
          return b.positionUsd - a.positionUsd;
      }
    });
  }, [audit, hideUnindexed, sortBy]);

  const hasActiveWalletTarget =
    auditMode === 'wallet' && (isDemoMode || Boolean(effectiveWalletAddress));
  const hasActiveTokenTarget = auditMode === 'token' && Boolean(activeTokenTarget);

  return (
    <div className="terminal-panel overflow-hidden flex flex-col">
      {/* Header + Mode Switcher */}
      <div className="p-4 border-b border-terminal-border/70 bg-terminal-bg/40 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-white">
                Wallet &amp; Token Radar
              </h2>
              {auditMode === 'wallet' && isDemoMode && (
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-terminal-warning/15 text-terminal-warning border border-terminal-warning/40 font-semibold">
                  DEMO WALLET
                </span>
              )}
              {auditMode === 'wallet' && !isDemoMode && connectedAddress && (
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-terminal-success/15 text-terminal-success border border-terminal-success/40 font-semibold">
                  {walletName || 'Connected'}
                </span>
              )}
              {auditMode === 'wallet' && !isDemoMode && !connectedAddress && scannedManualWallet && (
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-300 border border-blue-500/40 font-semibold">
                  Read-Only Wallet
                </span>
              )}
              {auditMode === 'token' && activeTokenTarget && (
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-terminal-success/15 text-terminal-success border border-terminal-success/40 font-semibold">
                  Single Token Audit (No Wallet)
                </span>
              )}
            </div>
            <p className="text-xs text-terminal-muted mt-1">
              Check liquidity depth, slippage risk, cross-DEX pool migration, CoinGecko listing status, 24h net flow, balances, trades, transfers, and realized/unrealized PnL — either for your whole wallet or any single token without a wallet.
            </p>
          </div>

          {/* Mode Toggle */}
          <div className="flex items-center gap-1.5 p-1 rounded-lg bg-terminal-bg border border-terminal-border self-start">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setAuditMode('token');
              }}
              className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
                auditMode === 'token'
                  ? 'bg-terminal-success text-white'
                  : 'text-terminal-muted hover:text-white'
              }`}
            >
              Check Any Token (No Wallet)
            </button>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setAuditMode('wallet');
              }}
              className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
                auditMode === 'wallet'
                  ? 'bg-terminal-success text-white'
                  : 'text-terminal-muted hover:text-white'
              }`}
            >
              Wallet Scanner
            </button>
          </div>
        </div>

        {/* Interactive Controls for Chosen Mode */}
        {auditMode === 'token' ? (
          <form
            onSubmit={handleTokenAuditSubmit}
            className="p-3 rounded-lg bg-terminal-bg/60 border border-terminal-border/70 space-y-3"
          >
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
              <div className="md:col-span-7">
                <label className="block text-[11px] uppercase tracking-wider text-terminal-muted mb-1">
                  Solana Token Mint Address
                </label>
                <input
                  type="text"
                  value={tokenMintInput}
                  onChange={(e) => setTokenMintInput(e.target.value)}
                  placeholder="Paste any Solana token mint address..."
                  className="terminal-input w-full py-2 text-xs font-mono"
                />
              </div>
              <div className="md:col-span-3">
                <label className="block text-[11px] uppercase tracking-wider text-terminal-muted mb-1">
                  Test Trade Size (USD)
                </label>
                <input
                  type="number"
                  min="0"
                  max="10000000"
                  step="50"
                  value={simulatedUsdInput}
                  onChange={(e) => setSimulatedUsdInput(e.target.value)}
                  placeholder="500"
                  className="terminal-input w-full py-2 text-xs font-mono"
                />
              </div>
              <div className="md:col-span-2 flex items-end">
                <button
                  type="submit"
                  disabled={isLoading}
                  className="terminal-button-primary w-full py-2 px-3 text-xs inline-flex items-center justify-center gap-1.5"
                >
                  {isLoading ? <OrbLoader state="searching" size={20} label="Checking..." className="!text-inherit" /> : 'Check Token'}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-terminal-muted">Quick examples:</span>
              {SAMPLE_TOKENS.map((sample) => (
                <button
                  key={sample.mint}
                  type="button"
                  onClick={() => handleSampleTokenClick(sample.mint)}
                  className="px-2.5 py-1 rounded bg-terminal-panel hover:bg-terminal-border/40 border border-terminal-border text-terminal-text font-mono text-[11px] transition-colors"
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </form>
        ) : (
          <div className="p-3 rounded-lg bg-terminal-bg/60 border border-terminal-border/70 flex flex-col lg:flex-row lg:items-end justify-between gap-3">
            <form
              onSubmit={handleManualWalletSubmit}
              className="flex-1 flex flex-col sm:flex-row gap-2"
            >
              <div className="flex-1">
                <label className="block text-[11px] uppercase tracking-wider text-terminal-muted mb-1">
                  Paste Any Solana Wallet Address (Read-Only, No Extension Needed)
                </label>
                <input
                  type="text"
                  value={manualWalletInput}
                  onChange={(e) => setManualWalletInput(e.target.value)}
                  placeholder="Enter a public Solana wallet address..."
                  className="terminal-input w-full py-2 text-xs font-mono"
                />
              </div>
              <button
                type="submit"
                disabled={isLoading}
                className="terminal-button-secondary px-4 py-2 text-xs self-end whitespace-nowrap"
              >
                Scan Address
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-terminal-muted">Public sample wallets:</span>
              {SAMPLE_WALLETS.map((sample) => (
                <button
                  key={sample.address}
                  type="button"
                  onClick={() => handleSampleWalletClick(sample.address)}
                  className="px-2.5 py-1 rounded bg-terminal-panel hover:bg-terminal-border/40 border border-terminal-border text-terminal-text text-[11px] transition-colors"
                  title={sample.address}
                >
                  {sample.label}
                </button>
              ))}
              <button
                type="button"
                onClick={onConnectWallet}
                className="terminal-button-primary px-3.5 py-2 text-xs whitespace-nowrap"
              >
                {connectedAddress ? 'Switch Wallet' : 'Connect Wallet'}
              </button>
              <button
                type="button"
                onClick={onActivateDemo}
                className="terminal-button-secondary px-3 py-2 text-xs whitespace-nowrap"
              >
                Try Demo Wallet
              </button>
              {(isDemoMode || connectedAddress || scannedManualWallet) && (
                <button
                  type="button"
                  onClick={() => {
                    setScannedManualWallet(null);
                    onDisconnectWallet();
                  }}
                  className="px-3 py-2 rounded text-xs border border-terminal-danger/40 text-terminal-danger hover:bg-terminal-danger/10 transition-colors"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Summary KPIs + Sort Controls */}
      {audit && (hasActiveWalletTarget || hasActiveTokenTarget) && (
        <div className="p-4 border-b border-terminal-border/60 bg-terminal-bg/30 space-y-3">
          {auditMode === 'wallet' && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="p-2.5 rounded bg-terminal-panel border border-terminal-border/60">
                <div className="text-[11px] text-terminal-muted">Scanned Tokens</div>
                <div className="text-base font-bold text-white font-mono">
                  {audit.summary.totalSplAccounts}
                  <span className="text-xs font-normal text-terminal-muted ml-1">
                    ({audit.summary.enrichedTokens} indexed)
                  </span>
                </div>
              </div>
              <div className="p-2.5 rounded bg-terminal-panel border border-terminal-border/60">
                <div className="text-[11px] text-terminal-muted">Est. Value</div>
                <div className="text-base font-bold text-terminal-success font-mono">
                  {audit.tokens.every((token) => token.availability.positionValue) && !audit.meta.nextOffset ? formatUsd(audit.summary.totalPositionUsd) : `${formatUsd(audit.summary.totalPositionUsd)} (partial)`}
                </div>
              </div>
              <div className="p-2.5 rounded bg-terminal-panel border border-terminal-border/60">
                <div className="text-[11px] text-terminal-muted">High Slippage Risk</div>
                <div
                  className={`text-base font-bold font-mono ${
                    audit.summary.highSlippageCount > 0
                      ? 'text-terminal-danger'
                      : 'text-terminal-success'
                  }`}
                >
                  {audit.summary.highSlippageCount}
                </div>
              </div>
              <div className="p-2.5 rounded bg-terminal-panel border border-terminal-border/60">
                <div className="text-[11px] text-terminal-muted">New Pool / Migration</div>
                <div className="text-base font-bold text-terminal-warning font-mono">
                  {audit.summary.newPoolAlertCount} / {audit.summary.liquidityMigrationCount}
                </div>
              </div>
              <div className="p-2.5 rounded bg-terminal-panel border border-terminal-border/60">
                <div className="text-[11px] text-terminal-muted">CoinGecko Listed</div>
                <div className="text-base font-bold text-white font-mono">
                  {audit.summary.coingeckoListedCount}
                </div>
              </div>
            </div>
          )}

          {auditMode === 'wallet' && <p className="text-[11px] text-terminal-muted">Showing {audit.tokens.length} of {audit.summary.totalSplAccounts} nonzero fungible token holdings. Probable 1-of-1 NFTs are excluded. Deep pool enrichment covers up to 10 indexed holdings per page; the rest use available top-pool data. Holdings can change between pages.</p>}
          {auditMode === 'wallet' && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-terminal-muted">Sort by:</span>
                {(
                  [
                    ['risk', 'Risk & Migration'],
                    ['value', 'Position USD'],
                    ['liquidity', 'Pool Liquidity'],
                    ['netflow', '24h Buy Flow'],
                  ] as Array<[SortKey, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSortBy(key)}
                    className={`px-2.5 py-1 rounded border text-xs transition-colors ${
                      sortBy === key
                        ? 'bg-terminal-success/15 text-terminal-success border-terminal-success/40'
                        : 'bg-terminal-panel text-terminal-muted border-terminal-border hover:text-terminal-text'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <label className="flex items-center gap-2 text-xs text-terminal-muted cursor-pointer">
                <input
                  type="checkbox"
                  checked={hideUnindexed}
                  onChange={(e) => setHideUnindexed(e.target.checked)}
                  className="rounded border-terminal-border bg-terminal-bg text-terminal-success focus:ring-0"
                />
                Hide tokens without DEX pools
              </label>
            </div>
          )}
        </div>
      )}

      {auditMode === 'wallet' && hasActiveWalletTarget && (
        <div className="px-4 pt-3 border-b border-terminal-border/60 bg-terminal-bg/20">
          <div
            role="tablist"
            aria-label="Wallet data views"
            className="flex gap-1 overflow-x-auto"
          >
            {(
              [
                ['overview', 'Liquidity Overview'],
                ['balances', 'Balances'],
                ['trades', 'Trades'],
                ['transfers', 'Transfers'],
                ['pnl', 'PnL'],
              ] as Array<[WalletDataTab, string]>
            ).map(([tab, label]) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={walletDataTab === tab}
                onClick={() => setWalletDataTab(tab)}
                className={`whitespace-nowrap px-3 py-2 text-xs font-semibold border-b-2 transition-colors ${
                  walletDataTab === tab
                    ? 'border-terminal-success text-terminal-success'
                    : 'border-transparent text-terminal-muted hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {walletDataTab !== 'overview' && <button type="button" disabled={walletProfileLoading || walletPageLoading} onClick={() => setProfileRevision((value) => value + 1)} className="my-2 text-xs text-terminal-success disabled:opacity-50">Refresh wallet data</button>}
        </div>
      )}

      {/* Body */}
      <div className="p-4 space-y-3">
        {error && (
          <div className="p-4 rounded-md bg-terminal-danger/10 border border-terminal-danger/30 text-sm text-terminal-danger flex items-center justify-between gap-3">
            <span>{error}</span>
            {(hasActiveWalletTarget || hasActiveTokenTarget) && (
              <button
                type="button"
                onClick={() => {
                  if (auditMode === 'token' && activeTokenTarget) {
                    runTokenAuditRequest(
                      activeTokenTarget,
                      Number(simulatedUsdInput) || 500,
                      true
                    );
                  } else {
                    runWalletAuditRequest(true);
                  }
                }}
                className="px-3 py-1 rounded bg-terminal-danger/20 hover:bg-terminal-danger/30 text-xs font-semibold"
              >
                Retry
              </button>
            )}
          </div>
        )}

        {isLoading && (
          <PreloaderPanel
            state={auditMode === 'token' ? 'searching' : 'solving'}
            title={
              auditMode === 'token'
                ? 'Auditing Solana token liquidity & flow'
                : 'Auditing wallet holdings & DEX liquidity'
            }
            subtitle={
              auditMode === 'token'
                ? 'Fetching CoinGecko Onchain pool depth, DEX migration & 24h net flow...'
                : 'Scanning SPL & Token-2022 balances and cross-DEX liquidity pools...'
            }
            variant="table"
            rows={4}
          />
        )}

        {!isLoading && !hasActiveWalletTarget && !hasActiveTokenTarget && !error && (
          <div className="py-8 space-y-5">
            <div className="text-center space-y-2">
              <p className="text-sm text-terminal-text font-medium">
                {auditMode === 'token'
                  ? 'Paste any Solana token mint address above or click a quick example ($TMR, JUP, BONK) to audit it without a wallet.'
                  : 'Connect Phantom / Solflare / Backpack, paste any public Solana wallet address, or click "Try Demo Wallet".'}
              </p>
              <p className="text-xs text-terminal-muted">
                Choose a source above to unlock live data for every token card.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="rounded-lg border border-terminal-border/70 bg-terminal-bg/50 p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] uppercase tracking-wider text-terminal-muted font-semibold">
                    Liquidity Health
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded border border-terminal-border bg-terminal-panel text-terminal-muted">
                    Awaiting scan
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-terminal-muted">Total reserve</span>
                  <span className="font-mono text-terminal-text">USD</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-terminal-muted">Position / pool depth</span>
                  <span className="font-mono text-terminal-text">Slippage risk</span>
                </div>
                <p className="text-[11px] leading-4 text-terminal-muted">
                  See pool depth and whether a test position could create high slippage.
                </p>
              </div>

              <div className="rounded-lg border border-terminal-border/70 bg-terminal-bg/50 p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] uppercase tracking-wider text-terminal-muted font-semibold">
                    Pool Migration Feed
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded border border-terminal-warning/30 bg-terminal-warning/10 text-terminal-warning">
                    Cross-DEX
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {['Raydium', 'Orca', 'Meteora', 'PumpSwap'].map((dex) => (
                    <span
                      key={dex}
                      className="text-[10px] px-2 py-0.5 rounded bg-terminal-panel border border-terminal-border text-terminal-text"
                    >
                      {dex}
                    </span>
                  ))}
                </div>
                <p className="text-[11px] leading-4 text-terminal-muted">
                  Track new pools, liquidity migration, launchpad graduation, and active DEXes.
                </p>
              </div>

              <div className="rounded-lg border border-terminal-border/70 bg-terminal-bg/50 p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] uppercase tracking-wider text-terminal-muted font-semibold">
                    24h Net Flow
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded border border-terminal-border bg-terminal-panel text-terminal-muted">
                    Buy / Sell
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-terminal-success">Accumulating</span>
                  <span className="text-terminal-danger">Distributing</span>
                </div>
                <div className="h-2 w-full rounded-full overflow-hidden bg-terminal-bg border border-terminal-border/60 flex">
                  <div className="w-1/2 bg-terminal-success/70" />
                  <div className="w-1/2 bg-terminal-danger/70" />
                </div>
                <p className="text-[11px] leading-4 text-terminal-muted">
                  Compare 24h buys and sells, buyer counts, and the resulting wallet sentiment.
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-terminal-border/70 bg-terminal-panel/40 px-4 py-3">
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-terminal-muted font-semibold">
                    Curated watch targets
                  </div>
                  <p className="mt-1 text-xs text-terminal-muted">
                    Start with an indexed token or a verified public SPL holder profile.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {[
                    ['$TMR', 'Project token'],
                    ['JUP', 'DEX ecosystem'],
                    ['BONK', 'High-activity memecoin'],
                    ['PYTH', 'Oracle ecosystem'],
                  ].map(([label, reason]) => (
                    <span
                      key={label}
                      className="rounded-md border border-terminal-border bg-terminal-bg px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="font-mono font-semibold text-terminal-text">{label}</span>
                      <span className="ml-1.5 text-terminal-muted">{reason}</span>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {!isLoading && walletDataTab === 'overview' && audit && (hasActiveWalletTarget || hasActiveTokenTarget) && sortedTokens.length === 0 && (
          <div className="py-12 text-center text-sm text-terminal-muted">
            No matching SPL tokens found.
          </div>
        )}

        {!isLoading &&
          auditMode === 'wallet' &&
          walletDataTab !== 'overview' &&
          hasActiveWalletTarget &&
          (() => {
            const endpoint =
              walletDataTab === 'balances'
                ? walletProfile?.balances
                : walletDataTab === 'trades'
                  ? walletProfile?.trades
                  : walletDataTab === 'transfers'
                    ? walletProfile?.transfers
                    : walletProfile?.pnl;

            if (walletProfileLoading) {
              return (
                <div className="py-6">
                  <PreloaderPanel
                    state="connecting"
                    title={`Loading CoinGecko Solana wallet ${walletDataTab}`}
                    subtitle="Querying live balances, trade history, transfers, and PnL..."
                    variant="table"
                    rows={4}
                    beam={false}
                  />
                </div>
              );
            }
            if (!endpoint) {
              return (
                <div className="py-10 text-center text-xs text-terminal-muted">
                  CoinGecko wallet data is not loaded yet.
                </div>
              );
            }
            if (endpoint.status === 'unavailable') {
              return (
                <div className="rounded-lg border border-terminal-warning/30 bg-terminal-warning/10 p-4">
                  <div className="text-sm font-semibold text-terminal-warning">
                    {walletDataTab.charAt(0).toUpperCase() + walletDataTab.slice(1)} unavailable
                  </div>
                  <p className="mt-1 text-xs leading-5 text-terminal-muted">
                    {endpoint.error}
                  </p>
                  {walletDataTab === 'transfers' && <p className="mt-2 text-[11px] text-terminal-muted">Native SOL transfers are not covered by this endpoint.</p>}
                </div>
              );
            }

            const provenance = <p className="text-[11px] text-terminal-muted">Source: CoinGecko · {endpoint.fetchedAt ? `Latest page fetched ${new Date(endpoint.fetchedAt).toLocaleString()}${endpoint.cached ? ' (server cache)' : ''}` : 'Fetch time unavailable'}</p>;

            if (walletDataTab === 'balances' && walletProfile?.balances.data) {
              const balances = walletProfile.balances.data;
              return (
                <div className="space-y-3">
                  {provenance}
                  {balances.totalHoldings !== null && balances.totalHoldings > balances.balances.length && <p className="text-xs text-terminal-muted">Showing {balances.balances.length} of {balances.totalHoldings} holdings.</p>}
                  {balances.balances.length === 0 && <p className="text-xs text-terminal-muted">No indexed token balances found for this wallet.</p>}
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                    <div className="terminal-panel p-3">
                      <div className="text-[11px] text-terminal-muted">Total Value</div>
                      <div className="mt-1 text-lg font-bold text-white">
                        {formatUsdString(balances.totalValueUsd)}
                      </div>
                    </div>
                    <div className="terminal-panel p-3">
                      <div className="text-[11px] text-terminal-muted">Matching Holdings</div>
                      <div className="mt-1 text-lg font-bold text-white">
                        {balances.totalHoldings?.toLocaleString() ?? 'N/A'}
                      </div>
                    </div>
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-terminal-border/70">
                    <table className="w-full text-xs">
                      <thead className="bg-terminal-panel text-terminal-muted">
                        <tr>
                          <th className="p-3 text-left">Token</th>
                          <th className="p-3 text-right">Balance</th>
                          <th className="p-3 text-right">Price</th>
                          <th className="p-3 text-right">24h</th>
                          <th className="p-3 text-right">USD Value</th>
                        </tr>
                      </thead>
                      <tbody>
                        {balances.balances.map((balance) => (
                          <tr key={`${balance.network}:${balance.address}`} className="border-t border-terminal-border/50">
                            <td className="p-3">
                              <div className="font-semibold text-white">{balance.symbol || balance.name || shortenAddress(balance.address, 5)}</div>
                              <div className="mt-0.5 max-w-[220px] truncate font-mono text-[10px] text-terminal-muted">{balance.address}</div>
                            </td>
                            <td className="p-3 text-right font-mono text-terminal-text">{balance.balance ?? balance.balanceRaw ?? 'N/A'}</td>
                            <td className="p-3 text-right font-mono">{formatUsdString(balance.priceUsd)}</td>
                            <td className="p-3 text-right font-mono">
                              {balance.h24PriceChangePercentage === null ? '—' : `${Number(balance.h24PriceChangePercentage).toFixed(2)}%`}
                            </td>
                            <td className="p-3 text-right font-mono font-semibold text-white">{formatUsdString(balance.valueUsd)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {balances.totalHoldings !== null && balances.totalHoldings > balances.balances.length && <button type="button" disabled={walletPageLoading} onClick={() => void loadWalletPage('balances')} className="text-xs text-terminal-success disabled:opacity-50">{walletPageLoading ? 'Loading…' : 'Load more balances'}</button>}
                  {walletPageError && <p role="alert" className="text-xs text-terminal-warning">{walletPageError}</p>}
                </div>
              );
            }

            if (walletDataTab === 'trades' && walletProfile?.trades.data) {
              const trades = walletProfile.trades.data;
              return (
                <div className="overflow-x-auto rounded-lg border border-terminal-border/70">
                  <div className="p-3">{provenance}{trades.trades.length === 0 && <p className="text-xs text-terminal-muted">No trades in the provider's default time window.</p>}</div>
                  <table className="w-full text-xs">
                    <thead className="bg-terminal-panel text-terminal-muted">
                      <tr>
                        <th className="p-3 text-left">Time</th>
                        <th className="p-3 text-left">DEX</th>
                        <th className="p-3 text-left">Kind</th>
                        <th className="p-3 text-right">Volume</th>
                        <th className="p-3 text-left">Transaction</th>
                      </tr>
                    </thead>
                    <tbody>
                      {trades.trades.map((trade) => (
                        <tr key={trade.id} className="border-t border-terminal-border/50">
                          <td className="p-3 whitespace-nowrap">{trade.blockTimestamp ? new Date(trade.blockTimestamp).toLocaleString() : '—'}</td>
                          <td className="p-3">{trade.poolDex}</td>
                          <td className={`p-3 font-semibold ${trade.kind === 'buy' ? 'text-terminal-success' : trade.kind === 'sell' ? 'text-terminal-danger' : 'text-terminal-text'}`}>{trade.kind}</td>
                          <td className="p-3 text-right font-mono">{formatUsdString(trade.volumeUsd)}</td>
                          <td className="p-3 font-mono text-terminal-muted">{shortenAddress(trade.txHash, 6)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {trades.nextCursor && (
                    <div className="border-t border-terminal-border/60 p-3 text-xs">
                      <button type="button" disabled={walletPageLoading} onClick={() => void loadWalletPage('trades')} className="text-terminal-success disabled:opacity-50">{walletPageLoading ? 'Loading…' : 'Load more trades'}</button>
                      {walletPageError && <p role="alert" className="mt-2 text-terminal-warning">{walletPageError}</p>}
                    </div>
                  )}
                </div>
              );
            }

            if (walletDataTab === 'transfers' && walletProfile?.transfers.data) {
              const transfers = walletProfile.transfers.data;
              return (
                <div className="overflow-x-auto rounded-lg border border-terminal-border/70">
                  <div className="p-3">{provenance}<p className="text-[11px] text-terminal-muted">Native SOL transfers are not included.</p>{transfers.transfers.length === 0 && <p className="text-xs text-terminal-muted">No token transfers in the provider's default time window.</p>}</div>
                  <table className="w-full text-xs">
                    <thead className="bg-terminal-panel text-terminal-muted">
                      <tr>
                        <th className="p-3 text-left">Time</th>
                        <th className="p-3 text-left">Direction</th>
                        <th className="p-3 text-left">Token</th>
                        <th className="p-3 text-right">Amount</th>
                        <th className="p-3 text-left">Counterparty</th>
                        <th className="p-3 text-left">Transaction</th>
                      </tr>
                    </thead>
                    <tbody>
                      {transfers.transfers.map((transfer) => (
                        <tr key={transfer.id} className="border-t border-terminal-border/50">
                          <td className="p-3 whitespace-nowrap">{transfer.blockTimestamp ? new Date(transfer.blockTimestamp).toLocaleString() : '—'}</td>
                          <td className={`p-3 font-semibold ${transfer.direction === 'in' ? 'text-terminal-success' : 'text-terminal-danger'}`}>{transfer.direction}</td>
                          <td className="p-3">{transfer.symbol || transfer.name || shortenAddress(transfer.tokenAddress, 5)}</td>
                          <td className="p-3 text-right font-mono">{transfer.amount ?? transfer.amountRaw ?? 'N/A'}</td>
                          <td className="p-3 font-mono text-terminal-muted">{shortenAddress(transfer.direction === 'in' ? transfer.fromAddress : transfer.toAddress, 5)}</td>
                          <td className="p-3 font-mono text-terminal-muted">{transfer.txHash ? <a href={`https://solscan.io/tx/${encodeURIComponent(transfer.txHash)}`} target="_blank" rel="noreferrer">{shortenAddress(transfer.txHash, 6)}</a> : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {transfers.nextCursor && (
                    <div className="border-t border-terminal-border/60 p-3 text-xs">
                      <button type="button" disabled={walletPageLoading} onClick={() => void loadWalletPage('transfers')} className="text-terminal-success disabled:opacity-50">{walletPageLoading ? 'Loading…' : 'Load more transfers'}</button>
                      {walletPageError && <p role="alert" className="mt-2 text-terminal-warning">{walletPageError}</p>}
                    </div>
                  )}
                </div>
              );
            }

            if (walletDataTab === 'pnl' && walletProfile?.pnl.data) {
              const pnl = walletProfile.pnl.data;
              return (
                <div className="space-y-3">
                  {provenance}
                  {pnl.totalTokens !== null && pnl.totalTokens > pnl.tokenStats.length && <p className="text-xs text-terminal-muted">Showing {pnl.tokenStats.length} of {pnl.totalTokens} tokens.</p>}
                  {pnl.tokenStats.length === 0 && <p className="text-xs text-terminal-muted">No indexed PnL data for this wallet.</p>}
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                    <div className="terminal-panel p-3">
                      <div className="text-[11px] text-terminal-muted">Realized PnL</div>
                      <div className="mt-1 text-lg font-bold text-white">{formatUsdString(pnl.totalRealizedPnlUsd)}</div>
                    </div>
                    <div className="terminal-panel p-3">
                      <div className="text-[11px] text-terminal-muted">Unrealized PnL</div>
                      <div className="mt-1 text-lg font-bold text-white">{formatUsdString(pnl.totalUnrealizedPnlUsd)}</div>
                    </div>
                    <div className="terminal-panel p-3">
                      <div className="text-[11px] text-terminal-muted">Traded Tokens</div>
                      <div className="mt-1 text-lg font-bold text-white">{pnl.totalTokens ?? 'N/A'}</div>
                    </div>
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-terminal-border/70">
                    <table className="w-full text-xs">
                      <thead className="bg-terminal-panel text-terminal-muted">
                        <tr>
                          <th className="p-3 text-left">Token</th>
                          <th className="p-3 text-right">Realized</th>
                          <th className="p-3 text-right">Unrealized</th>
                          <th className="p-3 text-right">Avg Buy</th>
                          <th className="p-3 text-right">Avg Sell</th>
                          <th className="p-3 text-right">Buys / Sells</th>
                          <th className="p-3 text-right">Total Buy / Sell USD</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pnl.tokenStats.map((token) => (
                          <tr key={`${token.network}:${token.address}`} className="border-t border-terminal-border/50">
                            <td className="p-3">
                              <div className="font-semibold text-white">{token.symbol || token.name || shortenAddress(token.address, 5)}</div>
                              <div className="mt-0.5 font-mono text-[10px] text-terminal-muted">{token.address}</div>
                            </td>
                            <td className="p-3 text-right font-mono">{formatUsdString(token.realizedPnlUsd)}</td>
                            <td className="p-3 text-right font-mono">{formatUsdString(token.unrealizedPnlUsd)}</td>
                            <td className="p-3 text-right font-mono">{formatUsdString(token.averageBuyPriceUsd)}</td>
                            <td className="p-3 text-right font-mono">{formatUsdString(token.averageSellPriceUsd)}</td>
                            <td className="p-3 text-right font-mono">{token.totalBuyCount ?? 'N/A'} / {token.totalSellCount ?? 'N/A'}</td>
                            <td className="p-3 text-right font-mono">{formatUsdString(token.totalBuyUsd)} / {formatUsdString(token.totalSellUsd)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {pnl.totalTokens !== null && pnl.totalTokens > pnl.tokenStats.length && <button type="button" disabled={walletPageLoading} onClick={() => void loadWalletPage('pnl')} className="text-xs text-terminal-success disabled:opacity-50">{walletPageLoading ? 'Loading…' : 'Load more PnL'}</button>}
                  {walletPageError && <p role="alert" className="text-xs text-terminal-warning">{walletPageError}</p>}
                </div>
              );
            }
            return null;
          })()}

        {!isLoading &&
          walletDataTab === 'overview' &&
          (hasActiveWalletTarget || hasActiveTokenTarget) &&
          sortedTokens.map((token) => {
            const slippage = getSlippageBadge(token.slippageRisk);
            const totalFlow = token.netFlow24h.buys + token.netFlow24h.sells;
            const buyPct = totalFlow > 0 ? Math.round(token.netFlow24h.buyRatioPct) : 50;
            const riskScoreClass =
              token.riskScore >= 70
                ? 'border-terminal-danger/40 bg-terminal-danger/10 text-terminal-danger'
                : token.riskScore >= 40
                  ? 'border-terminal-warning/40 bg-terminal-warning/10 text-terminal-warning'
                  : 'border-terminal-success/40 bg-terminal-success/10 text-terminal-success';

            return (
              <div
                key={token.mint}
                className={`rounded-lg border p-4 bg-terminal-bg/50 space-y-3 ${
                  token.slippageRisk === 'HIGH'
                    ? 'border-terminal-danger/40'
                    : token.migration.hasLiquidityMigration || token.migration.hasNewPoolAlert
                      ? 'border-terminal-warning/40'
                      : 'border-terminal-border/70'
                }`}
              >
                {/* Token Header Row */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {token.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={token.imageUrl}
                        alt={token.symbol}
                        className="h-10 w-10 rounded-full object-cover border border-terminal-border flex-shrink-0"
                      />
                    ) : (
                      <div className="h-10 w-10 rounded-full bg-terminal-panel border border-terminal-border flex items-center justify-center text-xs font-bold text-terminal-success flex-shrink-0">
                        {token.symbol.slice(0, 3)}
                      </div>
                    )}

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-white text-base">
                          {token.symbol} <MintBadge mint={token.mint} />
                        </span>
                        <span className="text-xs text-terminal-muted truncate max-w-[180px]">
                          {token.name}
                        </span>
                        {token.coingeckoListed ? (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 font-semibold">
                            CoinGecko Listed
                          </span>
                        ) : (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-terminal-panel text-terminal-muted border border-terminal-border">
                            Onchain Only
                          </span>
                        )}
                        <span
                          title={`Heuristic attention score, not a probability. Liquidity ${token.riskScoreBreakdown.liquidity}, migration ${token.riskScoreBreakdown.migration}, new pool ${token.riskScoreBreakdown.newPool}, distribution ${token.riskScoreBreakdown.distribution}, position size ${token.riskScoreBreakdown.positionSize}.`}
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${riskScoreClass}`}
                        >
                          Attention {token.riskScore}/100 {Object.values(token.availability).every(Boolean) ? '(heuristic)' : '(partial heuristic)'}
                        </span>
                      </div>
                      <div className="text-xs font-mono text-terminal-muted flex flex-wrap items-center gap-2 mt-0.5">
                        <span>{shortenAddress(token.mint, 5)}</span>
                        <span>·</span>
                        <span>
                          Price: <strong className="text-terminal-text">{token.availability.price ? formatUsd(token.priceUsd) : 'N/A'}</strong>
                        </span>
                        <span>·</span>
                        <span>
                          {auditMode === 'token' ? 'Test Position' : 'Balance'}:{' '}
                          <strong className="text-terminal-text">
                            {formatAmount(token.uiAmount)}
                          </strong>
                        </span>
                        <span>·</span>
                        <span>
                          Value: <strong className="text-white">{token.availability.positionValue ? formatUsd(token.positionUsd) : 'N/A'}</strong>
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* One-click Solana Actions */}
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={token.jupiterSwapUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded bg-terminal-success/20 hover:bg-terminal-success/30 text-terminal-success border border-terminal-success/40 text-xs font-semibold transition-colors"
                    >
                      Swap / Exit via Jupiter ↗
                    </a>
                    {token.primaryPoolUrl && (
                      <a
                        href={token.primaryPoolUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded bg-terminal-panel hover:bg-terminal-border/40 text-terminal-text border border-terminal-border text-xs transition-colors"
                      >
                        Open Pool ↗
                      </a>
                    )}
                    {onSelectToken && (
                      <button
                        type="button"
                        onClick={() => onSelectToken(token.mint)}
                        className="px-3 py-1.5 rounded bg-terminal-bg hover:bg-terminal-border/40 text-terminal-muted hover:text-white border border-terminal-border text-xs transition-colors"
                      >
                        Monitor Live
                      </button>
                    )}
                  </div>
                </div>

                {/* 3 Analytical Modules Grid */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-terminal-border/40">
                  {/* 1. Liquidity Health */}
                  <div className="p-3 rounded-md bg-terminal-panel/60 border border-terminal-border/60 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] uppercase tracking-wider text-terminal-muted font-semibold">
                        Liquidity Health
                      </span>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded border font-semibold ${slippage.classes}`}
                      >
                        {slippage.label}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-terminal-muted">Total Reserve:</span>
                      <span className="font-mono text-white font-semibold">
                        {token.availability.reserve ? formatUsd(token.totalReserveInUsd) : 'N/A'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-terminal-muted">Position / Pool Depth:</span>
                      <span className="font-mono text-terminal-text">
                        {token.positionShareOfPoolPct !== null
                          ? `${token.positionShareOfPoolPct.toFixed(3)}%`
                          : '—'}
                      </span>
                    </div>
                    {token.slippageWarning && (
                      <p className="text-[11px] text-terminal-warning pt-0.5">
                        {token.slippageWarning}
                      </p>
                    )}
                  </div>

                  {/* 2. Pool Migration Feed */}
                  <div className="p-3 rounded-md bg-terminal-panel/60 border border-terminal-border/60 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] uppercase tracking-wider text-terminal-muted font-semibold">
                        Pool Migration Feed
                      </span>
                      <div className="flex items-center gap-1">
                        {token.migration.hasNewPoolAlert && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-terminal-warning/20 text-terminal-warning border border-terminal-warning/40 font-semibold">
                            New Pool Alert
                          </span>
                        )}
                        {token.migration.hasLiquidityMigration && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/40 font-semibold">
                            Migration
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {token.migration.dexes.length > 0 ? (
                        token.migration.dexes.map((dex) => (
                          <span
                            key={dex}
                            className="text-[10px] px-2 py-0.5 rounded bg-terminal-bg border border-terminal-border text-terminal-text"
                          >
                            {dex}
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-terminal-muted">No active DEX pools</span>
                      )}
                    </div>

                    {token.migration.migrationReasons.length > 0 ? (
                      <ul className="text-[11px] text-terminal-warning space-y-0.5">
                        {token.migration.migrationReasons.slice(0, 2).map((reason) => (
                          <li key={reason}>• {reason}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-[11px] text-terminal-muted">
                        {token.pools.length} pool(s) tracked across Solana DEXes
                      </p>
                    )}
                  </div>

                  {/* 3. 24h Net Flow */}
                  <div className="p-3 rounded-md bg-terminal-panel/60 border border-terminal-border/60 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] uppercase tracking-wider text-terminal-muted font-semibold">
                        24h Net Flow
                      </span>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded border font-semibold ${
                          token.netFlow24h.sentiment === 'Accumulating'
                            ? 'bg-terminal-success/15 text-terminal-success border-terminal-success/40'
                            : token.netFlow24h.sentiment === 'Distributing'
                              ? 'bg-terminal-danger/15 text-terminal-danger border-terminal-danger/40'
                              : 'bg-terminal-bg text-terminal-muted border-terminal-border'
                        }`}
                      >
                        {token.netFlow24h.sentiment}
                      </span>
                    </div>

                    {token.availability.flow24h ? <><div className="flex items-center justify-between text-xs font-mono">
                      <span className="text-terminal-success">
                        {token.netFlow24h.buys} Buys ({token.netFlow24h.buyers} buyers)
                      </span>
                      <span className="text-terminal-danger">
                        {token.netFlow24h.sells} Sells
                      </span>
                    </div>

                    <div className="h-2 w-full rounded-full overflow-hidden bg-terminal-bg border border-terminal-border/60 flex">
                      <div
                        className="bg-terminal-success transition-all duration-300"
                        style={{ width: `${buyPct}%` }}
                      />
                      <div
                        className="bg-terminal-danger transition-all duration-300"
                        style={{ width: `${100 - buyPct}%` }}
                      />
                    </div></> : <p className="text-xs text-terminal-muted">Complete 24h pool flow is unavailable.</p>}
                  </div>
                </div>
              </div>
            );
          })}
      </div>

      {auditMode === 'wallet' && walletDataTab === 'overview' && audit?.meta.nextOffset != null && <div className="px-4 pb-4"><button type="button" disabled={isLoading || isLoadingMoreAudit} onClick={() => void runWalletAuditRequest(false, true)} className="terminal-button-secondary text-xs">{isLoadingMoreAudit ? 'Loading more holdings…' : 'Load more holdings'}</button></div>}

      {/* Attribution Footer */}
      <div className="px-4 py-3 border-t border-terminal-border/60 bg-terminal-bg/60 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-terminal-muted">
        <span>Market &amp; Onchain Data powered by CoinGecko API</span>
        {audit && (
          <span className="font-mono text-[11px]">
            Source: {audit.meta.dataSource} · assembled {new Date(audit.meta.generatedAt).toLocaleString()}{audit.meta.marketFetchedAt ? ` · token data fetched ${new Date(audit.meta.marketFetchedAt).toLocaleString()}` : ''}
          </span>
        )}
      </div>
    </div>
  );
}
