import type { CgOhlcvTuple, CgPoolResource } from '@/types/coingecko';

export const intervals = {
  '24h': { width: 3600, count: 24 },
  '7d': { width: 86400, count: 7 },
  '30d': { width: 86400, count: 30 },
};
export type Window = keyof typeof intervals;

/** Prefer a pool old enough to cover the window, then the most active base market. */
export function matchingPool(pools: CgPoolResource[], mint: string, from: number) {
  const matching = pools.filter(pool => pool.attributes?.address &&
    [pool.relationships?.base_token, pool.relationships?.quote_token]
      .some(ref => ref?.data?.id === 'solana_' + mint));
  const established = (p: CgPoolResource) => Number(Date.parse(p.attributes.pool_created_at ?? '') <= from);
  const base = (p: CgPoolResource) => Number(p.relationships?.base_token?.data?.id === 'solana_' + mint);
  const volume = (p: CgPoolResource) => Number(p.attributes.volume_usd?.h24) || 0;
  return matching.sort((a, b) => established(b) - established(a) || base(b) - base(a) || volume(b) - volume(a))[0];
}

/** Use closed UTC intervals only. A missing bucket breaks the whole-period comparison. */
export function tokenLifecycle(rows: CgOhlcvTuple[], period: Window, now: number) {
  const { width, count } = intervals[period];
  const end = Math.floor(now / 1000 / width) * width;
  const start = end - count * width;
  const buckets = new Map<number, CgOhlcvTuple | null>();
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 6 || !row.every(Number.isFinite)) continue;
    const [time, open, high, low, close, volume] = row;
    if (time < start || time >= end || time % width || low <= 0 || volume < 0 ||
        low > Math.min(open, close) || high < Math.max(open, close)) continue;
    const previous = buckets.get(time);
    // Ignore identical duplicates. Conflicting prices cannot establish a close.
    buckets.set(time, previous === undefined || previous?.every((v, i) => v === row[i]) ? row : null);
  }
  const slots = Array.from({ length: count }, (_, i) => {
    const time = start + i * width;
    return { time, candle: buckets.get(time) ?? null };
  });
  const valid = slots.flatMap(slot => slot.candle ? [slot.candle] : []);
  const peak = valid.length ? Math.max(...valid.map(c => c[2])) : null;
  const floor = valid.length ? Math.min(...valid.map(c => c[3])) : null;
  const summary = valid.length === count && peak !== null ? {
    change: (valid[count - 1][4] / valid[0][1] - 1) * 100,
    belowPeak: (valid[count - 1][4] / peak - 1) * 100,
    volume: valid.reduce((sum, row) => sum + row[5], 0),
  } : null;
  return { start, end, slots, received: valid.length, peak, floor, summary };
}
