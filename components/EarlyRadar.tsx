'use client';

import MintBadge from './MintBadge';
import RadarSnapshot from './RadarSnapshot';
import { useCallback, useEffect, useState } from 'react';
import { OrbLoader, PreloaderPanel } from '@/components/Preloader';
import {
  AccumulationRadarResponse,
  AccumulationSignalItem,
} from '@/types/coingecko';
import { shortenAddress } from '@/lib/utils';

interface EarlyRadarProps {
  connectedAddress?: string;
  onSelectToken?: (tokenAddress: string) => void;
  onAuditToken?: (tokenAddress: string) => void;
}

function formatUsdCompact(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  if (value >= 1) return `$${value.toFixed(2)}`;
  return `$${value.toFixed(4)}`;
}

function formatPriceUsd(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return 'N/A';
  if (value >= 1) return `$${value.toFixed(3)}`;
  if (value >= 0.001) return `$${value.toFixed(5)}`;
  return `$${value.toExponential(2)}`;
}

function formatPoolAge(createdAt: string | null): string {
  if (!createdAt) return 'Unknown age';
  const diffMs = Date.now() - Date.parse(createdAt);
  if (!Number.isFinite(diffMs) || diffMs < 0) return 'Just now';
  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  if (hours < 1) return `${Math.max(1, Math.floor(diffMs / 60000))}m ago`;
  if (hours < 48) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function getScoreBadgeClasses(score: number, passedAll: boolean): string {
  if (passedAll && score >= 80) {
    return 'bg-terminal-success/20 text-terminal-success border-terminal-success/50';
  }
  if (score >= 60) {
    return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';
  }
  if (score >= 40) {
    return 'bg-terminal-warning/15 text-terminal-warning border-terminal-warning/40';
  }
  return 'bg-terminal-bg text-terminal-muted border-terminal-border';
}

function BuySellBar({
  label,
  buys,
  sells,
  buyers,
  sellers,
}: {
  label: string;
  buys: number;
  sells: number;
  buyers: number;
  sellers: number;
}) {
  const total = buys + sells;
  const buyPct = total > 0 ? Math.round((buys / total) * 100) : 50;
  const sellPct = total > 0 ? 100 - buyPct : 50;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-terminal-muted font-medium">{label}</span>
        <span className="font-mono text-terminal-text">
          <span className="text-terminal-success">{buys}B</span>
          {' / '}
          <span className="text-terminal-danger">{sells}S</span>
          <span className="text-terminal-muted ml-1.5">
            ({buyers} buyers / {sellers} sellers)
          </span>
        </span>
      </div>
      <div className="h-2 w-full rounded-full overflow-hidden bg-terminal-bg border border-terminal-border/60 flex">
        <div
          className="bg-terminal-success transition-all duration-300"
          style={{ width: `${buyPct}%` }}
        />
        <div
          className="bg-terminal-danger transition-all duration-300"
          style={{ width: `${sellPct}%` }}
        />
      </div>
    </div>
  );
}

function CriterionPill({ passed, label }: { passed: boolean; label: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] border ${
        passed
          ? 'bg-terminal-success/10 text-terminal-success border-terminal-success/30'
          : 'bg-terminal-bg/60 text-terminal-muted border-terminal-border/60'
      }`}
    >
      <span>{passed ? '✓' : '·'}</span>
      <span>{label}</span>
    </span>
  );
}

export default function EarlyRadar({ connectedAddress, onSelectToken, onAuditToken }: EarlyRadarProps) {
  const [data, setData] = useState<AccumulationRadarResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAllCandidates, setShowAllCandidates] = useState(false);

  const loadRadar = useCallback(async (refresh = false) => {
    setIsLoading(true);
    setError(null);
    try {
      const url = `/api/cg/early-radar${refresh ? '?refresh=1' : ''}`;
      const res = await fetch(url);
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload?.error || 'Failed to load Early Radar');
      }
      setData(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Early Radar');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRadar(false);
  }, [loadRadar]);

  const displayedItems: AccumulationSignalItem[] = data
    ? showAllCandidates
      ? data.candidates
      : data.signals.length > 0
        ? data.signals
        : data.candidates
    : [];

  const showingFallbackCandidates =
    Boolean(data?.candidates.length) && !showAllCandidates && (data?.signals.length ?? 0) === 0;

  return (
    <div className="terminal-panel overflow-hidden flex flex-col">
      {/* Header */}
      <div className="p-4 border-b border-terminal-border/70 bg-terminal-bg/40 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-2.5 w-2.5 rounded-full bg-terminal-success animate-pulse" />
            <h2 className="text-lg font-bold text-white">
              Early Radar — Long-Tail Accumulation
            </h2>
            {data && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-terminal-success/15 text-terminal-success border border-terminal-success/30 font-mono">
                {data.signals.length} {data.signals.length === 1 ? 'signal' : 'signals'}
              </span>
            )}
          </div>
          <p className="text-xs text-terminal-muted mt-1">
            Solana pools ($15K–$500K liquidity) with rising buyer pressure &amp; 3h vs 9h volume surge before price breakout (-5% to +25% 6h drift).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAllCandidates((prev) => !prev)}
            className={`px-3 py-1.5 rounded text-xs font-medium border transition-colors ${
              showAllCandidates
                ? 'bg-terminal-success/15 text-terminal-success border-terminal-success/40'
                : 'bg-terminal-panel text-terminal-muted border-terminal-border hover:text-terminal-text'
            }`}
          >
            {showAllCandidates
              ? `All Evaluated (${data?.candidates.length ?? 0})`
              : `Strict Signals (${data?.signals.length ?? 0})`}
          </button>

          <button
            type="button"
            onClick={() => loadRadar(true)}
            disabled={isLoading}
            className="terminal-button-secondary px-3 py-1.5 text-xs flex items-center gap-1.5"
          >
            {isLoading ? (
              <OrbLoader state="searching" size={20} label="Scanning..." />
            ) : (
              <>
                <svg
                  className="h-3.5 w-3.5"
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                  />
                </svg>
                Refresh Radar
              </>
            )}
          </button>
        </div>
      </div>

      {/* Scan summary strip */}
      {data && (
        <div className="px-4 py-2 bg-terminal-bg/60 border-b border-terminal-border/50 flex flex-wrap items-center justify-between gap-2 text-[11px] text-terminal-muted">
          <div className="flex flex-wrap items-center gap-4">
            <span>
              Pools scanned: <strong className="text-terminal-text">{data.meta.scannedPools}</strong>
            </span>
            <span>
              In $15K–$500K corridor: <strong className="text-terminal-text">{data.meta.corridorPools}</strong>
            </span>
            <span>
              Evaluated: <strong className="text-terminal-text">{data.meta.evaluatedPools}</strong>
            </span>
          </div>
          <div>
            {Date.now() >= data.meta.cacheExpiresAt ? 'Stale scan' : data.meta.cached ? 'Cached calculation' : 'Calculated scan'} · Assembled{' '}
            {new Date(data.meta.generatedAt).toLocaleTimeString()} · {data.meta.dataSource} · Oldest input {new Date(data.meta.observedAt).toLocaleString()}
          </div>
        </div>
      )}

      {/* Body */}
      <div className="p-4 space-y-4">
        {data && data.candidates.length > 0 && <RadarSnapshot key={connectedAddress} address={connectedAddress} data={data} />}
        {showingFallbackCandidates && displayedItems.length > 0 && (
          <div className="p-3 rounded-md bg-terminal-warning/10 border border-terminal-warning/30 text-xs text-terminal-warning">
            No Solana pools currently match all 4 strict accumulation thresholds simultaneously. Showing closest scored candidates in the $15K–$500K liquidity corridor with their criteria breakdown.
          </div>
        )}

        {error && (
          <div role="alert" className="p-4 rounded-md bg-terminal-danger/10 border border-terminal-danger/30 text-sm text-terminal-danger flex items-center justify-between gap-3">
            <span>{error}</span>
            <button
              type="button"
              disabled={isLoading}
              onClick={() => loadRadar(true)}
              className="px-3 py-1 rounded bg-terminal-danger/20 hover:bg-terminal-danger/30 text-xs font-semibold"
            >
              Retry
            </button>
          </div>
        )}

        {isLoading && !data && (
          <PreloaderPanel
            state="searching"
            title="Scanning Solana new & trending pools"
            subtitle="Evaluating 12h OHLCV candles, buyer imbalance & liquidity corridor ($15K–$500K)..."
            variant="cards"
            rows={3}
          />
        )}

        {!isLoading && data && displayedItems.length === 0 && (
          <div className="py-12 text-center text-sm text-terminal-muted">
            No candidate pools found in the $15,000 – $500,000 liquidity corridor right now.
          </div>
        )}

        {!isLoading && !data && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="rounded-lg border border-terminal-border/70 bg-terminal-bg/50 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] uppercase tracking-wider text-terminal-muted font-semibold">
                  Accumulation Score
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded border border-terminal-success/30 bg-terminal-success/10 text-terminal-success">
                  0–100
                </span>
              </div>
              <p className="text-xs leading-5 text-terminal-text">
                The score combines buyer imbalance, volume acceleration and price stability. Small buyer samples and repeated buys from few addresses reduce the flow score.
              </p>
              <p className="text-[11px] leading-4 text-terminal-muted">
                Higher scores indicate stronger accumulation conditions inside the selected
                $15K–$500K liquidity corridor.
              </p>
            </div>

            <div className="rounded-lg border border-terminal-border/70 bg-terminal-bg/50 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] uppercase tracking-wider text-terminal-muted font-semibold">
                  Buy Pressure &amp; Volume
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded border border-terminal-border bg-terminal-panel text-terminal-muted">
                  1h / 6h
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded border border-terminal-border/60 bg-terminal-panel/60 p-2">
                  <div className="text-terminal-muted">1h buy pressure</div>
                  <div className="mt-1 font-mono text-terminal-success">Buys vs sells</div>
                </div>
                <div className="rounded border border-terminal-border/60 bg-terminal-panel/60 p-2">
                  <div className="text-terminal-muted">3h / 9h volume</div>
                  <div className="mt-1 font-mono text-terminal-success">Volume surge</div>
                </div>
              </div>
              <p className="text-[11px] leading-4 text-terminal-muted">
                Shows whether buyers and trading volume are increasing before a potential breakout.
              </p>
            </div>

            <div className="rounded-lg border border-terminal-border/70 bg-terminal-bg/50 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] uppercase tracking-wider text-terminal-muted font-semibold">
                  Price &amp; Liquidity Safety
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded border border-terminal-warning/30 bg-terminal-warning/10 text-terminal-warning">
                  Risk filters
                </span>
              </div>
              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-terminal-muted">6h price drift</span>
                  <span className="font-mono text-terminal-text">-5% to +25%</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-terminal-muted">24h volume / liquidity</span>
                  <span className="font-mono text-terminal-text">&lt; 15x</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-terminal-muted">Minimum liquidity</span>
                  <span className="font-mono text-terminal-text">$15K</span>
                </div>
              </div>
              <p className="text-[11px] leading-4 text-terminal-muted">
                Filters out already-pumped tokens and potentially washed-volume pools.
              </p>
            </div>
          </div>
        )}

        <div className="space-y-3">
          {displayedItems.map((item) => {
            const { metrics } = item;
            const surgePositive = metrics.volumeSurgePct >= 50;
            const driftInZone = metrics.priceDrift6hPct >= -5 && metrics.priceDrift6hPct <= 25;

            return (
              <div
                key={item.poolAddress}
                className={`rounded-lg border p-4 bg-terminal-bg/50 transition-colors hover:border-terminal-success/40 ${
                  item.passedAllCriteria
                    ? 'border-terminal-success/40'
                    : 'border-terminal-border/70'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  {/* Left: Token identity & Score badge */}
                  <div className="flex items-start gap-3 min-w-0">
                    {item.tokenImage ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.tokenImage}
                        alt={item.tokenSymbol}
                        className="h-10 w-10 rounded-full object-cover border border-terminal-border flex-shrink-0"
                      />
                    ) : (
                      <div className="h-10 w-10 rounded-full bg-terminal-panel border border-terminal-border flex items-center justify-center text-sm font-bold text-terminal-success flex-shrink-0">
                        {item.tokenSymbol.slice(0, 2)}
                      </div>
                    )}

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-white text-base truncate">
                          {item.tokenSymbol} <MintBadge mint={item.tokenAddress} />
                        </span>
                        <span className="text-xs text-terminal-muted truncate max-w-[160px]">
                          {item.tokenName}
                        </span>
                        <span className="text-[11px] px-2 py-0.5 rounded bg-terminal-panel border border-terminal-border text-terminal-text">
                          {item.dexName}
                        </span>
                        <span className="text-[11px] text-terminal-muted">
                          {formatPoolAge(item.poolCreatedAt)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-terminal-muted">
                        <span>{shortenAddress(item.tokenAddress, 5)}</span>
                        <span>·</span>
                        <span>Price: {formatPriceUsd(metrics.priceUsd)}</span>
                        <span>·</span>
                        <span>Liq: {formatUsdCompact(metrics.reserveInUsd)}</span>
                        <span>·</span>
                        <span>FDV: {formatUsdCompact(metrics.fdvUsd)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Right: Accumulation Score Badge */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div
                      className={`px-3 py-1.5 rounded-md border text-xs font-bold flex flex-wrap items-center gap-2 ${getScoreBadgeClasses(
                        item.accumulationScore,
                        item.passedAllCriteria
                      )}`}
                    >
                      <span className="font-mono text-sm">{item.accumulationScore}/100 {Object.values(metrics.availability).every(Boolean) ? '(heuristic)' : '(partial)'}</span>
                      <span>—</span>
                      <span>{item.stage === 'expanded' ? 'Watch Closely · 3/4' : item.stage === 'incomplete' ? 'Incomplete checks' : item.tier}</span>
                    </div>
                  </div>
                </div>

                {/* Middle: Divergence Metrics + Buy/Sell Bars */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4 pt-3 border-t border-terminal-border/40">
                  {/* Price Drift vs Volume Surge divergence */}
                  <div className="p-3 rounded-md bg-terminal-panel/70 border border-terminal-border/60 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[11px] uppercase tracking-wider text-terminal-muted">
                        Price Drift (6h)
                      </div>
                      <div
                        className={`text-base font-mono font-bold mt-0.5 ${
                          driftInZone ? 'text-terminal-text' : 'text-terminal-warning'
                        }`}
                      >
                        {metrics.availability.priceDrift6h ? `${metrics.priceDrift6hPct >= 0 ? '+' : ''}${metrics.priceDrift6hPct.toFixed(1)}%` : 'N/A'}
                      </div>
                    </div>

                    <div className="text-terminal-muted text-xs font-mono">vs</div>

                    <div className="text-right">
                      <div className="text-[11px] uppercase tracking-wider text-terminal-muted">
                        Volume Surge (3h/9h)
                      </div>
                      <div
                        className={`text-base font-mono font-bold mt-0.5 ${
                          surgePositive ? 'text-terminal-success' : 'text-terminal-muted'
                        }`}
                      >
                        {metrics.availability.volumeAcceleration ? <>{metrics.volumeSurgePct >= 0 ? '+' : ''}{metrics.volumeSurgePct.toFixed(0)}% <span className="text-[11px] font-normal">({metrics.volumeAccelerationRatio.toFixed(2)}x)</span></> : 'N/A · incomplete candles'}
                      </div>
                    </div>
                  </div>

                  {/* Buy vs Sell 1h / 6h mini-indicators */}
                  <div className="p-3 rounded-md bg-terminal-panel/70 border border-terminal-border/60 space-y-2">
                    {metrics.availability.flow1h ? <BuySellBar
                      label="1h Flow"
                      buys={metrics.h1Buys}
                      sells={metrics.h1Sells}
                      buyers={metrics.h1Buyers}
                      sellers={metrics.h1Sellers}
                    /> : <p className="text-xs text-terminal-muted">1h flow unavailable</p>}
                    {metrics.availability.flow6h ? <BuySellBar
                      label="6h Flow"
                      buys={metrics.h6Buys}
                      sells={metrics.h6Sells}
                      buyers={metrics.h6Buyers}
                      sellers={metrics.h6Sellers}
                    /> : <p className="text-xs text-terminal-muted">6h flow unavailable</p>}
                  </div>

                  {/* Safety & Actions */}
                  <div className="p-3 rounded-md bg-terminal-panel/70 border border-terminal-border/60 flex flex-col justify-between gap-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-terminal-muted">24h Vol / Liq</span>
                      <span
                        className={`font-mono font-semibold ${
                          metrics.volumeToReserveRatio24h < 15
                            ? 'text-terminal-success'
                            : 'text-terminal-danger'
                        }`}
                      >
                        {metrics.availability.volume24h ? `${formatUsdCompact(metrics.volume24hUsd)} (${metrics.volumeToReserveRatio24h.toFixed(1)}x)` : 'N/A'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {onSelectToken && (
                        <button
                          type="button"
                          onClick={() => onSelectToken(item.tokenAddress)}
                          className="px-2.5 py-1 rounded bg-terminal-success/20 hover:bg-terminal-success/30 text-terminal-success border border-terminal-success/40 text-xs font-semibold transition-colors"
                        >
                          Monitor Live
                        </button>
                      )}
                      {onAuditToken && (
                        <button
                          type="button"
                          onClick={() => onAuditToken(item.tokenAddress)}
                          className="px-2.5 py-1 rounded bg-terminal-panel hover:bg-terminal-border/40 text-terminal-text border border-terminal-border text-xs font-semibold transition-colors"
                        >
                          Audit Pools
                        </button>
                      )}
                      <a
                        href={item.geckoTerminalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded bg-terminal-bg hover:bg-terminal-border/40 text-terminal-text border border-terminal-border text-xs transition-colors"
                      >
                        Pool ↗
                      </a>
                      <a
                        href={item.jupiterSwapUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded bg-terminal-bg hover:bg-terminal-border/40 text-terminal-text border border-terminal-border text-xs transition-colors"
                      >
                        Jupiter ↗
                      </a>
                    </div>
                  </div>
                </div>

                {/* Criteria pills */}
                <div className="flex flex-wrap items-center gap-2 mt-3">
                  <CriterionPill
                    passed={item.criteria.buyPressure}
                    label={metrics.availability.flow1h && metrics.availability.flow6h ? 'Buys 1h ≥3 & >1.35× sells · Buyers 6h ≥5 & >1.25× sellers' : 'Buy pressure unavailable'}
                  />
                  <CriterionPill
                    passed={item.criteria.volumeAcceleration}
                    label={metrics.availability.volumeAcceleration ? 'Volume Accel (3h ≥1.5x 9h)' : 'Volume acceleration unavailable'}
                  />
                  <CriterionPill
                    passed={item.criteria.lowPriceDrift}
                    label={metrics.availability.priceDrift6h ? 'Low Drift (-5%..+25%)' : 'Drift unavailable'}
                  />
                  <CriterionPill
                    passed={item.criteria.liquiditySafety}
                    label={metrics.availability.volume24h ? 'Liquidity (<15x Vol/Liq)' : 'Volume / liquidity unavailable'}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Required Attribution Footer */}
      <div className="px-4 py-3 border-t border-terminal-border/60 bg-terminal-bg/60 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-terminal-muted">
        <span>Market &amp; Onchain Data powered by CoinGecko API</span>
        {data && (
          <span className="font-mono text-[11px]">
            Source: {data.meta.dataSource}
          </span>
        )}
      </div>
    </div>
  );
}
