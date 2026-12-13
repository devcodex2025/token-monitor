export interface SnapshotTimes {
  tokenFetchedAt?: number | null;
  poolFetchedAt?: number | null;
  simplePriceFetchedAt?: number | null;
}

export function snapshotTimes(meta: SnapshotTimes) {
  const times = [meta.tokenFetchedAt, meta.poolFetchedAt, meta.simplePriceFetchedAt]
    .filter((time): time is number => typeof time === 'number' && Number.isFinite(time) && time > 0);
  if (!times.length) return 'Fetch time unavailable';
  const first = Math.min(...times);
  const last = Math.max(...times);
  const stamp = (value: number) => new Date(value).toISOString().slice(0, 19).replace('T', ' ');
  return 'Fetched ' + stamp(first) + (stamp(first) === stamp(last) ? '' : ' – ' + stamp(last)) + ' UTC';
}

export function formatUsd(value: number | null | undefined, available = true): string {
  if (!available || value == null || !Number.isFinite(value) || value < 0) return 'N/A';
  if (value === 0) return '$0.00';
  if (value >= 1_000_000_000) return '$' + (value / 1_000_000_000).toFixed(2) + 'B';
  if (value >= 1_000_000) return '$' + (value / 1_000_000).toFixed(2) + 'M';
  if (value >= 1_000) return '$' + (value / 1_000).toFixed(2) + 'K';
  return '$' + (value < 0.0001 ? value.toPrecision(4) : value.toFixed(6));
}
