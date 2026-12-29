'use client';

import MintBadge from './MintBadge';
import { useEffect, useState, type FormEvent } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import Link from 'next/link';
import HeroIcon from '@/components/HeroIcon';
import { PreloaderPanel } from '@/components/Preloader';
import { shortenAddress, validateSolanaAddress } from '@/lib/utils';
import type { TrackedPortfolio } from '@/types/trackedPortfolio';

const storageKey = 'tm-tracked-portfolios-v1';
const maxSaved = 10;
const refreshIntervalMs = 120_000;
const pageSize = 25;
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const prices = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumSignificantDigits: 6 });
const quantity = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 8 });
const button = 'inline-flex items-center justify-center rounded-lg border border-terminal-outline bg-terminal-tint px-3 py-2 text-sm font-semibold text-terminal-link disabled:opacity-50';

export default function PortfolioTracker() {
  const { publicKey } = useWallet();
  const [saved, setSaved] = useState<string[]>([]);
  const [input, setInput] = useState('');
  const [wallet, setWallet] = useState('');
  const [result, setResult] = useState<{ wallet: string; portfolio: TrackedPortfolio } | null>(null);
  const [revision, setRevision] = useState(0);
  const [visibleCount, setVisibleCount] = useState(pageSize);
  const [loading, setLoading] = useState(false);
  const [inputError, setInputError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [storageError, setStorageError] = useState('');
  const portfolio = result?.wallet === wallet ? result.portfolio : null;

  useEffect(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
      if (!Array.isArray(stored)) return;
      const entries = [...new Set(stored.filter((address): address is string =>
        typeof address === 'string' && validateSolanaAddress(address),
      ))].slice(0, maxSaved);
      setSaved(entries);
      setWallet(entries[0] ?? '');
    } catch {
      setStorageError('Saved portfolios could not be read from this browser.');
    }
  }, []);

  useEffect(() => {
    if (!wallet) return;
    const controller = new AbortController();
    let pending = false;
    async function refresh() {
      if (pending || controller.signal.aborted) return;
      pending = true;
      setLoading(true);
      setLoadError('');
      try {
        const response = await fetch('/api/portfolios/tracker', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ wallet }),
          signal: controller.signal,
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? 'Unable to load this portfolio.');
        if (!controller.signal.aborted) setResult({ wallet, portfolio: data });
      } catch (error) {
        if (!controller.signal.aborted) setLoadError(error instanceof Error ? error.message : 'Unable to load this portfolio.');
      } finally {
        pending = false;
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void refresh();
    const interval = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, refreshIntervalMs);
    return () => {
      controller.abort();
      window.clearInterval(interval);
    };
  }, [wallet, revision]);

  function openWallet(address: string) {
    const next = address.trim();
    if (!validateSolanaAddress(next)) {
      setInputError('Enter a valid Solana wallet address.');
      return;
    }
    setInputError('');
    setLoadError('');
    setInput(next);
    setVisibleCount(pageSize);
    setWallet(next);
    setRevision((value) => value + 1);
  }

  function saveWallets(next: string[]) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setSaved(next);
      setStorageError('');
    } catch {
      setStorageError('This browser could not save your portfolio list.');
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    openWallet(input);
  }

  return (
    <main className="mx-auto max-w-6xl space-y-5 p-4 md:p-8">
      <header className="rounded-2xl border border-terminal-border bg-gradient-to-br from-terminal-tint via-terminal-panel to-terminal-side p-5 sm:p-7">
        <div className="mb-3 inline-flex rounded-xl bg-terminal-tint p-3 text-terminal-link"><HeroIcon name="wallet" /></div>
        <h1 className="text-3xl font-bold tracking-tight text-white">Portfolio Tracker</h1>
        <p className="mt-2 max-w-2xl text-sm text-terminal-secondary">See the SOL, SPL and Token-2022 balances of an existing wallet. A public address is enough to get started.</p>
      </header>

      <div className="grid items-start gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside className="space-y-4">
          <form onSubmit={submit} className="space-y-3 rounded-xl border border-terminal-border bg-terminal-panel p-4">
            <label htmlFor="tracker-wallet" className="text-sm font-semibold text-white">Solana wallet address</label>
            <input id="tracker-wallet" value={input} onChange={(event) => { setInput(event.target.value); setInputError(''); }}
              maxLength={48} spellCheck={false} autoCapitalize="off" autoComplete="off" aria-invalid={Boolean(inputError)}
              aria-describedby={inputError ? 'tracker-wallet-error' : undefined}
              placeholder="Wallet public key" className="block w-full rounded-lg border border-terminal-border bg-terminal-input px-3 py-2 text-sm text-terminal-text"
            />
            {inputError && <p id="tracker-wallet-error" role="alert" className="text-xs text-terminal-danger">{inputError}</p>}
            <div className="flex flex-wrap gap-2">
              <button type="submit" className={button}>View portfolio</button>
              {publicKey && <button type="button" className={button} onClick={() => openWallet(publicKey.toBase58())}>Use connected wallet</button>}
            </div>
          </form>

          <section aria-labelledby="saved-portfolios" className="rounded-xl border border-terminal-border bg-terminal-panel p-4">
            <h2 id="saved-portfolios" className="text-sm font-semibold text-white">Saved wallets</h2>
            <p className="mt-1 text-xs text-terminal-muted">Addresses stay in this browser.</p>
            {saved.length > 0 && <ul className="mt-3 space-y-2">
              {saved.map((address) => (
                <li className="flex items-center justify-between gap-2" key={address}>
                  <button type="button" className={button} aria-pressed={address === wallet} title={address} onClick={() => openWallet(address)}>
                    <span className="font-mono">{shortenAddress(address, 6)}</span>
                  </button>
                  <button type="button" className="text-xs text-terminal-muted hover:text-terminal-danger" aria-label={`Remove wallet ${shortenAddress(address, 6)}`} onClick={() => saveWallets(saved.filter((entry) => entry !== address))}>Remove</button>
                </li>
              ))}
            </ul>}
            {storageError && <p role="status" className="mt-2 text-xs text-terminal-warning">{storageError}</p>}
          </section>
        </aside>

        <section aria-labelledby="tracker-holdings" className="min-w-0 rounded-xl border border-terminal-border bg-terminal-panel">
          <div className="flex flex-wrap justify-between gap-3 border-b border-terminal-border p-4 sm:p-5">
            <div>
              <h2 id="tracker-holdings" className="font-semibold text-white">Wallet holdings</h2>
              {wallet && <p title={wallet} className="mt-1 text-xs font-mono text-terminal-muted">{shortenAddress(wallet, 7)}</p>}
            </div>
            {wallet && (
              <div className="flex flex-wrap gap-2">
                {portfolio && !saved.includes(wallet) && <button type="button" disabled={saved.length >= maxSaved} className={button}
                  onClick={() => saveWallets([wallet, ...saved])}>Save wallet</button>}
                <button type="button" disabled={loading} className={button} onClick={() => setRevision((value) => value + 1)}>{loading && portfolio ? 'Refreshing…' : 'Refresh'}</button>
              </div>
            )}
          </div>
          {!wallet && <p className="p-5 text-sm text-terminal-secondary">Enter a Solana address or select a saved wallet to see its balances.</p>}
          {wallet && !portfolio && !loadError && <div className="p-4">
            <PreloaderPanel state="working" title="Loading wallet holdings" subtitle="Reading Solana balances and available market quotes." variant="table" rows={3} />
          </div>}
          {loadError && <p role="alert" className="m-4 rounded-lg border border-terminal-border px-3 py-2 text-sm text-terminal-warning">{loadError}{portfolio && ' Showing the previous snapshot.'}</p>}
          {portfolio && (
            <>
              <div className="space-y-2 p-4 sm:p-5">
                <p className="text-xs text-terminal-muted">Priced holdings</p>
                <p className="text-2xl font-semibold tabular-nums text-white">
                  {portfolio.pricedValueUsd === null ? '—' : currency.format(portfolio.pricedValueUsd)}
                </p>
                <p className="text-xs text-terminal-secondary">
                  {portfolio.pricedCount} of {portfolio.positionCount} positions priced · Balances updated {new Date(portfolio.balanceUpdatedAt).toLocaleString()}
                </p>
                {portfolio.quotesUpdatedAt !== null && <p className="text-xs text-terminal-muted">Market quotes collected {new Date(portfolio.quotesUpdatedAt).toLocaleString()} · CoinGecko / GeckoTerminal</p>}
                {portfolio.quotesUnavailable && <p className="text-xs text-terminal-warning">Some market quotes are currently unavailable.</p>}
                {portfolio.quoteCoverageLimited && (
                  <p className="text-xs text-terminal-muted">Quote lookup covers up to {portfolio.quoteLimit} assets per refresh.</p>
                )}
                {saved.length >= maxSaved && !saved.includes(wallet) && <p className="text-xs text-terminal-muted">Remove a saved wallet to free one of the {maxSaved} slots.</p>}
              </div>
              {portfolio.positions.length === 0 ? <p className="px-5 pb-5 text-sm text-terminal-secondary">No positive SOL or token balances were found.</p> : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[430px] text-left text-sm">
                    <thead className="border-y border-terminal-border bg-terminal-side text-xs text-terminal-muted">
                      <tr><th scope="col" className="px-4 py-3">Asset</th><th scope="col" className="px-3 py-3 text-right">Balance</th><th scope="col" className="px-3 py-3 text-right">Price</th><th scope="col" className="px-4 py-3 text-right">Value</th></tr>
                    </thead>
                    <tbody className="divide-y divide-terminal-border">
                      {portfolio.positions.slice(0, visibleCount).map((position) => {
                        const label = position.symbol || position.name || (position.mint ? shortenAddress(position.mint, 5) : 'SOL');
                        return (
                          <tr key={position.mint ?? 'native'}>
                            <th scope="row" className="px-4 py-3 font-semibold text-terminal-text">
                              {position.mint ? <Link className="hover:underline" title={position.mint} href={`/tokens/${position.mint}`}>{label} <MintBadge mint={position.mint} /></Link> : label}
                              <span className="block text-xs font-normal text-terminal-muted">{position.mint ? shortenAddress(position.mint, 5) : 'Native SOL'}</span>
                            </th>
                            <td className="px-3 py-3 text-right tabular-nums">{quantity.format(position.amount)}</td>
                            <td className="px-3 py-3 text-right tabular-nums text-terminal-muted">{position.priceUsd === null ? '—' : prices.format(position.priceUsd)}</td>
                            <td className="px-4 py-3 text-right tabular-nums">{position.valueUsd === null ? 'Unpriced' : currency.format(position.valueUsd)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-terminal-border p-4">
                <div className="text-xs text-terminal-muted">
                  <p>Refreshes every 2 minutes while this tab is visible. Direct balances exclude staked and DeFi positions.</p>
                  {portfolio.positionCount > portfolio.positions.length && <p>Showing the first {portfolio.positions.length} positions.</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  {portfolio.positions.length > visibleCount && <button type="button" className={button} onClick={() => setVisibleCount((count) => count + pageSize)}>Show more</button>}
                  <Link className={button} href={`/monitor?wallet=${encodeURIComponent(wallet)}#wallet-radar`}>Open Wallet Radar</Link>
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
