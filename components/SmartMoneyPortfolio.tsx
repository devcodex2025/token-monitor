'use client';

import Link from 'next/link';
import dynamic from 'next/dynamic';
import type { WalletAuditResponse, WalletProfileResponse } from '@/types/coingecko';
import { shortenAddress } from '@/lib/utils';
import { ShimmeringText } from '@/components/bklit/shimmering-text';

const Allocation = dynamic(() => import('./SmartMoneyAllocation'), { ssr: false });

export type Portfolio = {
  holdings: Array<{ mint: string; label: string; amount: number | null; usd: number | null }>;
  source: string;
  updatedAt: number;
  coverage: string;
};

function finite(value: string | number | null | undefined) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

export async function fetchSmartMoneyPortfolio(address: string, signal: AbortSignal): Promise<Portfolio> {
  const request = (route: string, body: Record<string, unknown>) => fetch(route, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ walletAddress: address, ...body }),
    signal,
  });
  const response = await request('/api/cg/wallet-profile', { section: 'balances' });
  if (!response.ok) throw new Error('Wallet balances are temporarily unavailable.');
  const profile = await response.json() as WalletProfileResponse;
  const balances = profile.balances.data;

  if (balances) {
    const holdings = balances.balances.filter((item) => item.network.toLowerCase() === 'solana').map((item) => ({
      mint: item.address,
      label: item.symbol || item.name || shortenAddress(item.address, 4),
      amount: finite(item.balance),
      usd: finite(item.valueUsd),
    }));
    return {
      holdings,
      source: 'CoinGecko Wallet Balances',
      updatedAt: balances.meta.generatedAt,
      coverage: 'Solana assets returned by CoinGecko on the first page. Allocation uses priced positions only.',
    };
  }

  if (profile.balances.httpStatus === 429) throw new Error('CoinGecko rate limit reached. Reopen the wallet to retry.');
  const fallback = await request('/api/cg/wallet-audit', { summaryOnly: true });
  if (!fallback.ok) throw new Error('Solana RPC and market prices could not be loaded for this wallet.');
  const audit = await fallback.json() as WalletAuditResponse;
  return {
    holdings: audit.tokens.map((token) => ({
      mint: token.mint,
      label: token.symbol || token.name || shortenAddress(token.mint, 4),
      amount: finite(token.uiAmount),
      usd: token.availability.positionValue ? finite(token.positionUsd) : null,
    })),
    source: audit.meta.dataSource === 'geckoterminal-public' ? 'Solana RPC + GeckoTerminal' : 'Solana RPC + CoinGecko',
    updatedAt: audit.meta.generatedAt,
    coverage: 'First page of scanned SPL holdings. Native SOL is excluded. Allocation uses priced positions only.',
  };
}

const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });

export default function SmartMoneyPortfolio({ portfolio, loading, error }: {
  portfolio: Portfolio | null;
  loading: boolean;
  error: string | null;
}) {
  const holdings = [...(portfolio?.holdings ?? [])].sort((a, b) => (b.usd ?? -1) - (a.usd ?? -1));
  const priced = holdings.filter((holding) => (holding.usd ?? 0) > 0);
  const top = priced.slice(0, 5).map(({ label, usd }) => ({ label, value: usd! }));
  const other = priced.slice(5).reduce((sum, item) => sum + (item.usd ?? 0), 0);
  const slices = other > 0 ? [...top, { label: 'Other priced positions', value: other }] : top;
  const total = slices.reduce((sum, item) => sum + item.value, 0);

  return (
    <section className="terminal-panel min-w-0 p-4 sm:p-5" aria-labelledby="smart-money-portfolio">
      <h3 id="smart-money-portfolio" className="font-semibold text-terminal-text">Wallet portfolio</h3>
      {loading && (
        <div className="mt-4 space-y-3" role="status">
          <ShimmeringText text="Loading Solana holdings…" className="text-sm [--color:rgb(var(--tm-secondary))] [--shimmering-color:var(--bright)]" />
          <div aria-hidden="true" className="tm-skeleton mx-auto my-4 h-28 w-28 rounded-full" />
          <div aria-hidden="true" className="tm-skeleton h-8 rounded" />
          <div aria-hidden="true" className="tm-skeleton h-8 rounded" />
        </div>
      )}
      {error && <p className="mt-3 text-sm text-terminal-warning" role="status">{error}</p>}
      {portfolio && (
        <>
          <p className="mt-1 text-xl font-semibold tabular-nums text-terminal-text">{total > 0 ? dollars.format(total) : 'Valuation unavailable'}</p>
          <p className="mt-1 text-xs text-terminal-muted">{holdings.length} observed positions · {priced.length} priced</p>
          {slices.length > 0 && <Allocation slices={slices} />}
          {holdings.length ? (
            <ul aria-label="Observed holdings" className="mt-2 max-h-72 divide-y divide-terminal-border/60 overflow-y-auto">
              {holdings.map((holding, index) => (
                <li key={`${holding.mint}-${index}`} className="flex justify-between gap-2 py-2 text-xs">
                  <span className="min-w-0 truncate text-terminal-text">
                    {/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(holding.mint)
                      ? <Link className="hover:underline" href={`/tokens/${holding.mint}`}>{holding.label}</Link>
                      : holding.label}
                    {holding.amount !== null && <span className="ml-2 text-terminal-muted">{holding.amount.toLocaleString('en-US', { maximumSignificantDigits: 6 })}</span>}
                  </span>
                  <span className="shrink-0 tabular-nums text-terminal-muted">{holding.usd === null ? 'Unpriced' : dollars.format(holding.usd)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="mt-3 text-sm text-terminal-muted">The source returned no holdings in this snapshot.</p>}
          <p className="mt-3 text-xs text-terminal-muted">{portfolio.coverage}</p>
          <p className="mt-1 text-xs text-terminal-muted">{portfolio.source} · {new Date(portfolio.updatedAt).toLocaleString()}</p>
        </>
      )}
    </section>
  );
}
