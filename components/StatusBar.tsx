'use client';

import { shortenAddress } from '@/lib/utils';
import type { RateLimitInfo, TokenMonitorConfig } from '@/types';

interface StatusBarProps {
  isMonitoring: boolean;
  connectionStatus: 'disconnected' | 'connecting' | 'connected' | 'polling';
  tokenAddress: string;
  stats: {
    total: number;
    buys: number;
    sells: number;
    buyVolumeSOL: number;
    sellVolumeSOL: number;
    totalVolumeSOL: number;
  };
  rateLimit?: RateLimitInfo | null;
  lastUpdatedAt: number | null;
  mode: TokenMonitorConfig['mode'];
}

function formatTimestamp(timestamp?: number | null) {
  if (!timestamp) return null;
  const date = new Date(timestamp);
  return Number.isFinite(date.getTime()) ? date : null;
}

const statusStyles = {
  idle: { label: 'Inactive', color: 'text-terminal-muted' },
  connecting: { label: 'Connecting', color: 'text-terminal-warning' },
  loading: { label: 'Loading history', color: 'text-terminal-warning' },
  connected: { label: 'Live stream', color: 'text-terminal-link' },
  polling: { label: 'Polling history', color: 'text-terminal-warning' },
  history: { label: 'History ready', color: 'text-terminal-link' },
};

export default function StatusBar({
  isMonitoring, connectionStatus, tokenAddress, stats, rateLimit, lastUpdatedAt, mode,
}: StatusBarProps) {
  const state = connectionStatus === 'connecting' && mode === 'all' ? 'loading'
    : connectionStatus !== 'disconnected' ? connectionStatus
    : mode === 'all' && isMonitoring ? 'history' : 'idle';
  const status = statusStyles[state];
  const transport = state === 'polling' ? 'History API · 10s interval'
    : mode === 'all' ? 'History API' : 'WebSocket';
  const lastUpdate = formatTimestamp(lastUpdatedAt);
  const resetTime = formatTimestamp(rateLimit?.resetMs ?? (rateLimit?.reset ? rateLimit.reset * 1000 : null));
  const { remaining, limit } = rateLimit ?? {};

  return (
    <section aria-label="Monitor status" className="overflow-hidden rounded-xl border border-terminal-border bg-terminal-panel">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-terminal-border bg-terminal-side px-4 py-3">
        <h2 className="text-sm font-semibold text-terminal-text">Monitor status</h2>
        <span role="status" className={`inline-flex items-center gap-2 rounded-full border border-terminal-border px-2.5 py-1 text-xs font-semibold ${status.color}`}>
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
          {status.label}
        </span>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-x-5 gap-y-3 px-4 py-3 text-xs">
        <div>
          <p className="font-medium text-terminal-text">Helius <span className="font-normal text-terminal-muted">· {transport}</span></p>
          {tokenAddress && <p className="mt-1 text-terminal-muted">
            Token <span title={tokenAddress} className="font-mono text-terminal-secondary">{shortenAddress(tokenAddress, 6)}</span>
          </p>}
        </div>
        <div className="text-terminal-muted">
          {lastUpdate ? (
            <p>Updated <time className="text-terminal-secondary" dateTime={lastUpdate.toISOString()}>{lastUpdate.toLocaleString()}</time></p>
          ) : <p>{tokenAddress ? 'No transaction data yet' : 'Choose a token to begin'}</p>}
          {(remaining !== undefined || limit !== undefined) && (
            <p className="mt-1">
              Helius limit <span className={remaining === 0 ? 'font-semibold text-terminal-danger' : 'text-terminal-secondary'}>{remaining ?? '—'} / {limit ?? '—'}</span>
              {resetTime && <span> · Resets at <time dateTime={resetTime.toISOString()}>{resetTime.toLocaleTimeString()}</time></span>}
            </p>
          )}
        </div>
      </div>

      {stats.total > 0 && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-terminal-border px-4 py-3 text-xs sm:grid-cols-3">
          {[
            { label: 'Transactions', count: stats.total, volume: stats.totalVolumeSOL, color: 'text-terminal-text' },
            { label: 'Buys', count: stats.buys, volume: stats.buyVolumeSOL, color: 'text-terminal-success' },
            { label: 'Sells', count: stats.sells, volume: stats.sellVolumeSOL, color: 'text-terminal-danger' },
          ].map(({ label, count, volume, color }) => (
            <div key={label} className="space-y-1">
              <dt className="text-terminal-muted">{label}</dt>
              <dd className={`font-semibold tabular-nums ${color}`}>{count.toLocaleString()} <span className="font-normal text-terminal-secondary">· {volume.toFixed(2)} SOL</span></dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
