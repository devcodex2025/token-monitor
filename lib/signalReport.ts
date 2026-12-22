export const horizons = [1, 4, 6, 24, 168];
export const tolerance = 15 * 60_000;
export const hour = 3_600_000;

export interface Reading {
  observed_at: number;
  price_usd: number | null;
  volume_24h_usd: number | null;
  reserve_usd: number | null;
}
export interface Snapshot extends Reading {
  hours: number;
  status: 'observed' | 'pool_unavailable';
}
export interface Signal extends Reading {
  id: number;
  mint: string;
  pool: string;
  symbol: string;
  rules: string;
  source: string;
  stage: 'strict' | 'expanded';
  score: number;
  price_usd: number;
  snapshots: Snapshot[];
}

export const utc = (ms: number) => new Date(ms).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
export const usd = (n: number | null) => n === null ? 'Unavailable' :
  '$' + n.toLocaleString('en-US', { maximumSignificantDigits: 6 });
export const label = (h: number) => h === 168 ? '7d' : h === 0 ? 'Start' : h + 'h';

export function points(s: Signal, asOf: number) {
  return [0, ...horizons].map(hours => {
    const sample = hours ? s.snapshots.find(p => p.hours === hours && p.observed_at <= asOf) : s;
    const due = s.observed_at + hours * hour;
    const status = sample ? ('status' in sample ? sample.status : 'observed') :
      asOf >= due + tolerance ? 'missed' : 'pending';
    const change = sample?.price_usd ? 100 * (sample.price_usd / s.price_usd - 1) : null;
    const text = change === null ? (status === 'pool_unavailable' ? 'Pool unavailable' : status) :
      (change > 0 ? '+' : '') + change.toFixed(2) + '%';
    return { hours, sample, status, change, text };
  });
}

export function reportCsv(rows: Signal[], asOf: number) {
  // Fields are numerical, controlled vocabulary, canonical addresses or ISO dates.
  const lines = ['id,as_of_utc,mint,pool,stage,score,rules,source,hours,status,observed_utc,price_usd,volume_24h_usd,pool_reserve_usd,change_pct'];
  for (const row of rows) for (const point of points(row, asOf)) {
    const s = point.sample;
    lines.push([row.id, new Date(asOf).toISOString(), row.mint, row.pool, row.stage, row.score, row.rules,
      row.source, point.hours, point.status, s && new Date(s.observed_at).toISOString(),
      s?.price_usd, s?.volume_24h_usd, s?.reserve_usd, point.change].join(','));
  }
  return lines.join('\r\n') + '\r\n';
}

export function reportParams(id?: string, at?: string) {
  const now = Date.now();
  const asOf = at === undefined ? now : Number(at);
  if (!Number.isSafeInteger(asOf) || asOf <= 0 || asOf > now ||
    (id !== undefined && (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))))) return null;
  return { asOf, id: id === undefined ? undefined : Number(id) };
}
