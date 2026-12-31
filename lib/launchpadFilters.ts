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
