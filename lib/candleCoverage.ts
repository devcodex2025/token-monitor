import type { CgOhlcvTuple } from '@/types/coingecko';

export function candleCoverage(rows: CgOhlcvTuple[], period: string, now: number) {
  const interval = period === '12h' ? 3600 : 86400;
  const expected = period === '12h' ? 12 : period === '7d' ? 7 : 30;
  const current = Math.floor(now / (interval * 1000)) * interval;
  const unique = new Map<number, CgOhlcvTuple>();
  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 6 || !row.slice(0, 6).every(Number.isFinite)) continue;
    if (row[0] % interval || row[0] > current || row[0] <= current - interval * expected) continue;
    if (row.slice(1, 5).some(price => price <= 0) || row[5] < 0) continue;
    unique.set(row[0], row);
  }
  const candles = [...unique.values()].sort((a,b) => b[0] - a[0]);
  const received = candles.length;
  const status = received === expected ? 'complete' : received ? 'partial' : 'unavailable';
  return { candles, coverage: { expected, received, status, intervalSeconds: interval, currentBucketStart: current } };
}
