'use client';

import MintBadge, { VerifiedBadge } from './MintBadge';
import { useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import SampleMints, { sampleMints } from './SampleMints';
import HeroIcon from '@/components/HeroIcon';
import { ShimmeringText } from '@/components/bklit/shimmering-text';
import { shortenAddress, validateSolanaAddress } from '@/lib/utils';
import type { AccumulationSignalItem } from '@/types/coingecko';
import type { TokenizedStock } from '@/types/tokenizedStocks';

type Destination = {
  tokenMint?: string;
  verifiedStock?: boolean;
  label: string;
  detail: string;
  href: string;
  kind: string;
  icon: React.ComponentProps<typeof HeroIcon>['name'];
};

const shortcuts: Destination[] = [
  { label: 'Token Discovery', detail: 'New and trending Solana pools', href: '/analytics/discovery', kind: 'Workspace', icon: 'search' },
  { label: 'Smart Money', detail: 'Recent swaps and wallet holdings', href: '/smart-money', kind: 'Workspace', icon: 'flame' },
  { label: 'Tokenized Stocks', detail: 'Verified Solana stocks and ETFs', href: '/stocks', kind: 'Workspace', icon: 'BuildingLibrary' },
  { label: 'Wallet Radar', detail: 'Analyze a Solana wallet address', href: '/monitor#wallet-radar', kind: 'Workspace', icon: 'wallet' },
  { label: 'Solana', detail: 'SOL market chart', href: '/markets/solana', kind: 'Market', icon: 'activity' },
  { label: 'Bitcoin', detail: 'BTC market chart', href: '/markets/bitcoin', kind: 'Market', icon: 'activity' },
  { label: 'Ethereum', detail: 'ETH market chart', href: '/markets/ethereum', kind: 'Market', icon: 'activity' },
];

function score(query: string, value: string) {
  const normalized = value.toLowerCase();
  return normalized === query ? 3 : normalized.startsWith(query) ? 2 : Number(normalized.includes(query));
}

export default function WorkspaceSearch() {
  const router = useRouter();
  const titleId = useId();
  const listId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const [pools, setPools] = useState<AccumulationSignalItem[] | null>(null);
  const [poolFailed, setPoolFailed] = useState(false);
  const [stockResults, setStockResults] = useState<{ query: string; data: TokenizedStock[]; failed?: boolean }>();
  const value = query.trim();
  const needle = value.toLowerCase();
  const address = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value) && validateSolanaAddress(value);
  const lookup = value.length >= 2 && !address;

  function showSearch() {
    if (!dialog.current || dialog.current.open) return;
    dialog.current.showModal();
    setOpen(true);
    input.current?.focus();
  }

  useEffect(() => {
    function onShortcut(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') return;
      if (document.querySelector('[aria-modal="true"], dialog[open]')) return;
      event.preventDefault();
      showSearch();
    }
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, []);

  useEffect(() => {
    if (!open || !lookup || pools || poolFailed) return;
    const controller = new AbortController();
    fetch('/api/analytics/discovery', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Discovery is unavailable');
        const result = await response.json() as { candidates: AccumulationSignalItem[] };
        if (!controller.signal.aborted) setPools(result.candidates);
      })
      .catch(() => { if (!controller.signal.aborted) setPoolFailed(true); });
    return () => controller.abort();
  }, [open, lookup, pools, poolFailed]);

  useEffect(() => {
    if (!open || !lookup) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/stocks?q=${encodeURIComponent(value)}&limit=5`, { signal: controller.signal });
        if (!response.ok) throw new Error('Stocks are unavailable');
        const result = await response.json() as { data: TokenizedStock[] };
        if (!controller.signal.aborted) setStockResults({ query: value, data: result.data });
      } catch {
        if (!controller.signal.aborted) setStockResults({ query: value, data: [], failed: true });
      }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [open, lookup, value]);

  const stockMatch = stockResults?.query === value ? stockResults : undefined;
  const pending = lookup && ((!pools && !poolFailed) || !stockMatch);
  const pages = !value ? shortcuts.slice(0, 4) : shortcuts
    .map((item) => ({ item, weight: Math.max(score(needle, item.label), score(needle, item.detail)) }))
    .filter(({ weight }) => weight > 0)
    .sort((a, b) => b.weight - a.weight)
    .map(({ item }) => item);
  const poolMatches = lookup ? (pools ?? [])
    .map((item) => ({ item, score: Math.max(score(needle, item.tokenSymbol), score(needle, item.tokenName)) }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map(({ item }): Destination => ({ tokenMint: item.tokenAddress, label: item.tokenName, detail: item.tokenSymbol, href: `/tokens/${item.tokenAddress}`, kind: 'Token', icon: 'activity' })) : [];
  const stocks = (stockMatch?.data ?? []).map((item): Destination => ({
    verifiedStock: item.verificationStatus === 'verified', label: item.companyName, detail: item.tokenTicker, href: `/stocks/${item.mintAddress}`, kind: item.category, icon: 'BuildingLibrary',
  }));
  const direct: Destination[] = address ? [
    { label: 'Open token by mint', detail: shortenAddress(value, 7), href: `/tokens/${value}`, kind: 'Token', icon: 'activity' },
    { label: 'Inspect wallet address', detail: shortenAddress(value, 7), href: `/monitor?wallet=${encodeURIComponent(value)}#wallet-radar`, kind: 'Wallet', icon: 'wallet' },
  ] : [];
  const results: Destination[] = [...new Map([
    ...direct,
    ...sampleMints.filter(({ symbol, mint }) => value && (mint === value || symbol.toLowerCase() === needle.replace(/^\$/, '')))
      .map(({ symbol, mint }): Destination => ({
        tokenMint: mint, label: symbol + ' trades', detail: shortenAddress(mint, 7), href: '/monitor?sample=' + symbol,
        kind: 'Recent trades', icon: 'activity',
      })),
    ...pages, ...stocks, ...poolMatches,
    ...(value && !address ? [{ label: `Search Discovery for “${value}”`, detail: 'Open the filtered pool table', href: `/analytics/discovery?q=${encodeURIComponent(value)}`, kind: 'Search', icon: 'search' } as const] : []),
  ].map((item) => [item.href, item])).values()];
  const active = Math.min(selected, results.length - 1);

  function navigate(destination: Pick<Destination, 'href'>) {
    dialog.current?.close();
    const target = new URL(destination.href, window.location.origin);
    if (target.pathname === window.location.pathname && (target.search !== window.location.search || target.hash !== window.location.hash)) {
      window.location.assign(destination.href);
    } else {
      router.push(destination.href);
    }
  }

  return (
    <>
      <button ref={trigger} type="button" className="tm-search-trigger" aria-label="Search Token Monitor" aria-haspopup="dialog" onClick={showSearch}>
        <HeroIcon name="search" />
        <span>Search tokens, stocks, and wallets</span>
        <kbd aria-hidden="true">Ctrl / ⌘ K</kbd>
      </button>
      <dialog
        ref={dialog}
        className="tm-search-dialog"
        aria-labelledby={titleId}
        onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close(); }}
        onClose={() => {
          setOpen(false);
          setQuery('');
          setSelected(0);
          setPoolFailed(false);
          trigger.current?.focus();
        }}
      >
        <div className="tm-search-panel">
          <h2 id={titleId} className="sr-only">Search Token Monitor</h2>
          <div className="tm-search-input-row">
            <HeroIcon name="search" />
            <input
              ref={input}
              aria-label="Search names, tickers, or Solana addresses"
              role="combobox"
              type="text"
              autoComplete="off"
              spellCheck={false}
              maxLength={100}
              aria-expanded={open}
              aria-controls={listId}
              aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
              value={query}
              placeholder="Name, ticker, or Solana address"
              onChange={(event) => { setQuery(event.target.value); setSelected(0); }}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing || !results.length) return;
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  event.preventDefault();
                  const next = (active + (event.key === 'ArrowDown' ? 1 : results.length - 1)) % results.length;
                  setSelected(next);
                  document.getElementById(`${listId}-${next}`)?.scrollIntoView({ block: 'nearest' });
                } else if (event.key === 'Enter') {
                  event.preventDefault();
                  navigate(results[active]);
                }
              }}
            />
            <button type="button" className="tm-search-close" aria-label="Close search" onClick={() => dialog.current?.close()}>×</button>
          </div>
          {!value && (
            <>
              <SampleMints onSelect={({ symbol }) => navigate({ href: '/monitor?sample=' + symbol })} />
              <p className="tm-search-caption">Quick links</p>
            </>
          )}
          {pending && <p role="status" className="tm-search-status"><ShimmeringText text="Looking up tokens and stocks…" className="[--color:rgb(var(--tm-secondary))] [--shimmering-color:var(--bright)]" /></p>}
          {!pending && lookup && (poolFailed || stockMatch?.failed) && <p role="status" className="tm-search-status">Some search sources are temporarily unavailable.</p>}
          <div id={listId} role="listbox" aria-label="Search destinations" className="tm-search-results">
            {results.map((item, index) => (
              <div key={item.href} id={`${listId}-${index}`} role="option" aria-selected={index === active} className="tm-search-result" onClick={() => navigate(item)}>
                <HeroIcon name={item.icon} />
                <span className="tm-search-result-copy">
                  <strong>
                    <span>{item.label}</span>
                    {item.verifiedStock && <VerifiedBadge type="stocks" />}
                    {item.tokenMint && <MintBadge mint={item.tokenMint} />}
                  </strong>
                  <small>{item.detail}</small>
                </span>
                {value ? <span className="tm-search-kind">{item.kind}</span> : <span aria-hidden="true" className="tm-search-arrow">↗</span>}
              </div>
            ))}
          </div>
        </div>
      </dialog>
    </>
  );
}
