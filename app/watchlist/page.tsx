'use client';

import { plans } from '@/lib/plans';
import FeaturePlanCards from '@/components/FeaturePlanCards';
import { useEffect, useState } from 'react';
import { STORAGE_KEY, readGuest, syncGuestFavorites } from '@/lib/guestFavorites';
import DashboardShell from '@/components/DashboardShell';
import { useSession } from 'next-auth/react';

interface WatchlistItem {
  assetId: string;
  note: string;
  addedAt: string;
}

interface StockWatchlistItem {
  mintAddress: string;
  name: string | null;
  createdAt: number;
}



export default function WatchlistPage() {
  const { data: session, status } = useSession();
  const [items, setItems] = useState<WatchlistItem[]>([]);
  const [stockItems, setStockItems] = useState<StockWatchlistItem[]>([]);
  const [assetId, setAssetId] = useState('');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (status === 'loading') return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setItems([]);
    setStockItems([]);
    const load = async () => {
      const { signal } = controller;
      const favorites = async () => {
        if (status !== 'authenticated') {
          setItems(readGuest());
          return;
        }
        try {
          if (session?.user?.id) await syncGuestFavorites(session.user.id, signal);
        } catch (cause) {
          if (!signal.aborted) setError(cause instanceof Error ? cause.message : 'Unable to synchronize favorites');
        }
        const response = await fetch('/api/watchlist', { cache: 'no-store', signal });
        if (!response.ok) throw new Error('Unable to load favorites');
        const payload = await response.json();
        if (!signal.aborted) setItems(payload.items);
      };
      const stocks = async () => {
        const response = await fetch('/api/stocks/watchlist', { cache: 'no-store', signal });
        if (!response.ok) throw new Error('Unable to load tokenized stocks');
        const payload = await response.json();
        if (!signal.aborted) setStockItems(payload.items || []);
      };
      const results = await Promise.allSettled([favorites(), stocks()]);
      if (signal.aborted) return;
      const failures = results.flatMap(result => result.status === 'rejected' ? [result.reason.message] : []);
      if (failures.length) setError(failures.join(' '));
      setLoading(false);
    };
    void load();
    return () => controller.abort();
  }, [status, session?.user?.id]);

  const addFavorite = async () => {
    const value = assetId.trim();
    if (!value || value.length > 128 || note.length > 500) return;
    if (items.some(item => item.assetId === value)) {
      setError('This asset is already in your favorites.');
      return;
    }
    const item = { assetId: value, note: note.trim(), addedAt: new Date().toISOString() };
    setBusy(true);
    setError(null);
    try {
      if (status === 'authenticated') {
        const response = await fetch('/api/watchlist', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items: [item] }) });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || 'Unable to save favorite');
        setItems(payload.items);
      } else {
        const current = readGuest();
        if (current.length >= plans.free.limit) throw new Error('Free allows 10 tokens. Remove an asset or sign in to upgrade.');
        const next = current.some(entry => entry.assetId === value) ? current : [...current, item];
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        setItems(next);
      }
      setAssetId('');
      setNote('');
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to save favorite'); }
    finally { setBusy(false); }
  };

  const removeItem = async (item: WatchlistItem) => {
    setBusy(true);
    setError(null);
    try {
      if (status === 'authenticated') {
        const response = await fetch('/api/watchlist', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ assetId: item.assetId }) });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || 'Unable to remove favorite');
        setItems(payload.items);
      } else {
        const next = readGuest().filter((entry) => entry.assetId !== item.assetId);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        setItems(next);
      }
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to remove favorite'); }
    finally { setBusy(false); }
  };

  return (
    <DashboardShell title="Watchlists">
      <div className="px-5 pt-4 text-sm text-slate-400">Free includes 10 tokens and 10 stocks. <a className="text-orange-300" href="/pricing">Compare limits →</a></div>
      <main className="min-h-screen p-4 md:p-6">
        <div className="mx-auto max-w-[1500px] space-y-5">
          <header>
            <p className="text-xs uppercase tracking-[0.16em] text-terminal-accent">Personal</p>
            <h1 className="mt-1 text-2xl font-bold text-white">My Watchlists</h1>
            <p className="mt-2 text-sm text-[#8e9db1]">
              {status === 'authenticated' ? 'Your favorites and tokenized stocks are saved to your account. Guest items are merged when you sign in.' : 'Guest favorites are stored in this browser. Sign in to sync them to your account.'}
            </p>
          </header>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              void addFavorite();
            }}
            className="grid gap-3 rounded-lg border border-terminal-border bg-terminal-panel p-4 md:grid-cols-[1fr_1fr_auto]"
          >
            <input
              value={assetId}
              onChange={(event) => setAssetId(event.target.value)}
              aria-label="Mint or asset ID"
              maxLength={128}
              placeholder="Mint or asset ID"
              className="h-10 rounded-md border border-terminal-line bg-terminal-side px-3 text-sm text-white"
              required
            />
            <input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              aria-label="Optional note"
              maxLength={500}
              placeholder="Optional note"
              className="h-10 rounded-md border border-terminal-line bg-terminal-side px-3 text-sm text-white"
            />
            <button type="submit" disabled={loading || busy} className="h-10 rounded-md bg-terminal-button px-4 text-sm font-semibold text-white">
              Add to Favorites
            </button>
          </form>

          {error && <p role="alert" className="text-sm text-[#e47575]">{error}</p>}
          {!loading && <FeaturePlanCards feature="tokens" count={items.length} />}
          {!loading && <FeaturePlanCards feature="stocks" count={stockItems.length} />}
          {loading && <p role="status" className="text-sm text-terminal-secondary">Loading watchlist…</p>}
          <section className="overflow-x-auto rounded-lg border border-terminal-border bg-terminal-panel">
            <div className="border-b border-terminal-border px-4 py-3">
              <span className="text-sm font-semibold text-white">Favorites</span>
              <span className="ml-2 rounded bg-[#18345a] px-2 py-0.5 text-xs text-[#78aff2]">
                {items.length}
              </span>
            </div>
            {loading ? null : items.length === 0 ? (
              <div className="p-10 text-center text-sm text-terminal-muted">
                No favorites yet. <a href="/analytics/discovery" className="text-terminal-link underline">Explore tokens</a>
              </div>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="border-b border-terminal-border text-[11px] uppercase text-terminal-muted">
                  <tr>
                    <th className="p-3">Asset</th>
                    <th className="p-3">Note</th>
                    <th className="p-3">Added</th>
                    <th className="p-3"></th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.assetId} className="border-b border-terminal-border/60">
                      <td className="p-3">
                        {/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(item.assetId) ? (
                          <a
                            href={`/tokens/${item.assetId}`}
                            className="font-mono text-xs text-terminal-link"
                          >
                            {item.assetId}
                          </a>
                        ) : (
                          <span className="font-mono text-xs text-white">{item.assetId}</span>
                        )}
                      </td>
                      <td className="min-w-32 max-w-xs break-words p-3 text-terminal-secondary">{item.note || '—'}</td>
                      <td className="p-3 text-xs text-terminal-muted">
                        {new Date(item.addedAt).toLocaleString()}
                      </td>
                      <td className="p-3 text-right">
                        <button
                          type="button"
                          disabled={busy || loading}
                          onClick={() => void removeItem(item)}
                          className="text-xs text-[#e47575]"
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
          <section className="overflow-x-auto rounded-lg border border-terminal-border bg-terminal-panel">
            <div className="border-b border-terminal-border px-4 py-3">
              <span className="text-sm font-semibold text-white">Tokenized Stocks</span>
              <span className="ml-2 rounded bg-[#18345a] px-2 py-0.5 text-xs text-[#78aff2]">
                {stockItems.length}
              </span>
            </div>
            {loading ? null : stockItems.length === 0 ? (
              <div className="p-8 text-center text-sm text-terminal-muted">
                No stocks saved. <a href="/stocks" className="text-terminal-link underline">Explore stocks</a>
              </div>
            ) : (
              <div className="divide-y divide-terminal-border/60">
                {stockItems.map((item) => (
                  <div key={item.mintAddress} className="flex items-center justify-between gap-3 p-3 text-sm">
                    <div className="min-w-0">
                      <a href={`/stocks/${item.mintAddress}`} className="block truncate text-terminal-link">
                        {item.name || 'Verified tokenized stock'}
                      </a>
                      <div className="mt-1 truncate font-mono text-[11px] text-terminal-muted">{item.mintAddress}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        fetch('/api/stocks/watchlist', {
                          method: 'DELETE',
                          headers: {
                            'content-type': 'application/json',
                          },
                          body: JSON.stringify({ mintAddress: item.mintAddress }),
                        }).then(async (response) => {
                          if (!response.ok) throw new Error('Unable to remove tokenized stock');
                          setStockItems((current) => current.filter((entry) => entry.mintAddress !== item.mintAddress));
                        }).catch((err) => setError(err.message));
                      }}
                      className="text-xs text-[#e47575]"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </main>
    </DashboardShell>
  );
}
