import type { launchGroups } from './launchpads';

export type PoolGroup = ReturnType<typeof launchGroups>[number];
export const emptyFilters = { venue: '', liquidity: '', volume: '', age: '' };

export function volumeTotals(rows: { volume: number | null }[]) {
  const values = rows.flatMap(row => row.volume === null ? [] : [row.volume]);
  return { measured: values.length, volume: values.length ? values.reduce((sum, n) => sum + n, 0) : null };
}

export function filterLaunchGroups(sample: PoolGroup[], filters: typeof emptyFilters, now: number) {
  const { venue, liquidity, volume, age } = filters;
  const since = now - Number(age) * 3_600_000;
  return sample.flatMap(group => {
    if (venue && venue !== group.category && venue !== group.venue) return [];
    const rows = group.rows.filter(row =>
      (!liquidity || (row.reserve !== null && row.reserve >= Number(liquidity))) &&
      (!volume || (row.volume !== null && row.volume >= Number(volume))) &&
      (!age || (row.created !== null && row.created >= since && row.created <= now))
    );
    return rows.length ? [{ ...group, rows, ...volumeTotals(rows) }] : [];
  });
}

export type PoolRow = PoolGroup['rows'][number];
export type SortKey = 'name' | 'venue' | 'volume' | 'reserve' | 'created' | 'graduation' | 'turnover';

export function turnover(row: PoolRow) {
  return row.volume !== null && row.reserve ? row.volume / row.reserve : null;
}

function sortValue(row: PoolRow, key: SortKey) {
  if (key === 'turnover') return turnover(row);
  if (key === 'graduation' && row.completed) return 100;
  return row[key];
}

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export function sortedPools(rows: PoolRow[], key: SortKey, ascending: boolean) {
  return [...rows].sort((a, b) => {
    const x = sortValue(a, key);
    const y = sortValue(b, key);
    if ((x === null) !== (y === null)) return x === null ? 1 : -1;
    const diff = typeof x === 'number' && typeof y === 'number' ? x - y : collator.compare(String(x), String(y));
    return diff ? (ascending ? diff : -diff) : a.address.localeCompare(b.address, 'en');
  });
}

export function pageRange(total: number, requested: number, size: number) {
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(pages, Math.max(1, requested));
  const start = (page - 1) * size;
  return { pages, page, start, end: Math.min(start + size, total) };
}
