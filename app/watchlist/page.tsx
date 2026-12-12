'use client';

import { useEffect, useState } from 'react';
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

const STORAGE_KEY = 'tm_guest_watchlist_v1';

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
    const readGuest = (): WatchlistItem[] => {
      try {
        const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
        return Array.isArray(value) ? value.filter((item) =>
          item && typeof item.assetId === 'string' && typeof item.note === 'string' &&
          typeof item.addedAt === 'string' && Number.isFinite(Date.parse(item.addedAt))) : [];
      } catch { return []; }
    };
    const load = async () => {
      try {
        const guestItems = readGuest();
        if (status === 'authenticated') {
          const response = await fetch('/api/watchlist', {
            method: guestItems.length ? 'POST' : 'GET',
            headers: guestItems.length ? { 'content-type': 'application/json' } : undefined,
            body: guestItems.length ? JSON.stringify({ items: guestItems }) : undefined,
            cache: 'no-store', signal: controller.signal,
          });
          const payload = await response.json();
          if (!response.ok) throw new Error(payload.error || 'Unable to synchronize favorites');
          if (controller.signal.aborted) return;
          setItems(payload.items);
          if (guestItems.length) localStorage.removeItem(STORAGE_KEY);
        } else {
          setItems(guestItems);
        }
        const response = await fetch('/api/stocks/watchlist', { cache: 'no-store', signal: controller.signal });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || 'Unable to load tokenized stocks');
        if (!controller.signal.aborted) setStockItems(payload.items || []);
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Unable to load watchlist');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void load();
    return () => controller.abort();
  }, [status, session?.user?.id]);

  const addFavorite = async () => {
    const value = assetId.trim();
    if (!value || value.length > 128 || note.length > 500 || items.some((item) => item.assetId === value)) return;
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
        const next = [...items, item];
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
        const next = items.filter((entry) => entry.assetId !== item.assetId);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        setItems(next);
      }
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to remove favorite'); }
    finally { setBusy(false); }
  };

  return (
    <DashboardShell title="Watchlists">
      <main className="min-h-screen p-4 md:p-6">
        <div className="mx-auto max-w-[1500px] space-y-5">
          <header>
            <p className="text-xs uppercase tracking-[0.16em] text-[#59a7ff]">Personal</p>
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
            className="grid gap-3 rounded-lg border border-[#1b2b3f] bg-[#101827] p-4 md:grid-cols-[1fr_1fr_auto]"
          >
            <input
              value={assetId}
              onChange={(event) => setAssetId(event.target.value)}
              aria-label="Mint or asset ID"
              maxLength={128}
              placeholder="Mint or asset ID"
              className="h-10 rounded-md border border-[#23344a] bg-[#0a101a] px-3 text-sm text-white"
              required
            />
            <input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              aria-label="Optional note"
              maxLength={500}
              placeholder="Optional note"
              className="h-10 rounded-md border border-[#23344a] bg-[#0a101a] px-3 text-sm text-white"
            />
            <button type="submit" disabled={loading || busy} className="h-10 rounded-md bg-[#1f63d3] px-4 text-sm font-semibold text-white">
              Add to Favorites
            </button>
          </form>

          {error && <p role="alert" className="text-sm text-[#e47575]">{error}</p>}
          {loading && <p role="status" className="text-sm text-[#9aa6b8]">Loading watchlist…</p>}
          <section className="overflow-hidden rounded-lg border border-[#1b2b3f] bg-[#101827]">
            <div className="border-b border-[#1b2b3f] px-4 py-3">
              <span className="text-sm font-semibold text-white">Favorites</span>
              <span className="ml-2 rounded bg-[#18345a] px-2 py-0.5 text-xs text-[#78aff2]">
                {items.length}
              </span>
            </div>
            {items.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#718096]">
                No assets in this watchlist. Visit token discovery to add one.
              </div>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#1b2b3f] text-[11px] uppercase text-[#718096]">
                  <tr>
                    <th className="p-3">Asset</th>
                    <th className="p-3">Note</th>
                    <th className="p-3">Added</th>
                    <th className="p-3"></th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.assetId} className="border-b border-[#1b2b3f]/60">
                      <td className="p-3">
                        {/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(item.assetId) ? (
                          <a
                            href={`/tokens/${item.assetId}`}
                            className="font-mono text-xs text-[#69aefa]"
                          >
                            {item.assetId}
                          </a>
                        ) : (
                          <span className="font-mono text-xs text-white">{item.assetId}</span>
                        )}
                      </td>
                      <td className="p-3 text-[#9aa6b8]">{item.note || '—'}</td>
                      <td className="p-3 text-xs text-[#718096]">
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
          <section className="overflow-hidden rounded-lg border border-[#1b2b3f] bg-[#101827]">
            <div className="border-b border-[#1b2b3f] px-4 py-3">
              <span className="text-sm font-semibold text-white">Tokenized Stocks</span>
              <span className="ml-2 rounded bg-[#18345a] px-2 py-0.5 text-xs text-[#78aff2]">
                {stockItems.length}
              </span>
            </div>
            {stockItems.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#718096]">
                No verified tokenized stocks in this watchlist.
              </div>
            ) : (
              <div className="divide-y divide-[#1b2b3f]/60">
                {stockItems.map((item) => (
                  <div key={item.mintAddress} className="flex items-center justify-between gap-3 p-3 text-sm">
                    <div className="min-w-0">
                      <a href={`/stocks/${item.mintAddress}`} className="block truncate text-[#69aefa]">
                        {item.name || 'Verified tokenized stock'}
                      </a>
                      <div className="mt-1 truncate font-mono text-[11px] text-[#718096]">{item.mintAddress}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        fetch('/api/stocks/watchlist', {
                          method: 'DELETE',
                          headers: {
                            'content-type': 'application/json',
                            'x-guest-watchlist-id': 'tm_stock_guest_browser',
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
