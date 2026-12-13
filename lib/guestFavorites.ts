import type { FavoriteItem } from './authDb';

export const STORAGE_KEY = 'tm_guest_watchlist_v1';

export function readGuest(): FavoriteItem[] {
  const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
  if (!Array.isArray(value) || !value.every(item =>
    item && typeof item.assetId === 'string' && item.assetId.trim() && item.assetId.trim().length <= 128 &&
    typeof item.note === 'string' && item.note.length <= 500 &&
    typeof item.addedAt === 'string' && Number.isFinite(Date.parse(item.addedAt)))) {
    throw new Error('Guest favorites could not be read. Your browser copy has been kept.');
  }
  return value;
}

// Use batches within the public endpoint limit. Only clear the exact snapshot
// acknowledged by the account, so edits in another tab survive an in-flight sync.
export async function syncGuestFavorites(userId: string, signal: AbortSignal) {
  const snapshot = localStorage.getItem(STORAGE_KEY);
  if (!snapshot) return false;
  const items = readGuest();
  if (!items.length) return false;
  for (let offset = 0; offset < items.length; offset += 500) {
    const response = await fetch('/api/watchlist', {
      method: 'POST', signal,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ items: items.slice(offset, offset + 500), expectedUserId: userId }),
    });
    if (!response.ok) throw new Error('Unable to sync favorites. Your browser copy has been kept.');
  }
  if (!signal.aborted && localStorage.getItem(STORAGE_KEY) === snapshot) localStorage.removeItem(STORAGE_KEY);
  return true;
}
