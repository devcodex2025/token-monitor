import axios from 'axios';
import { postgres } from '@/lib/postgres';
import { fetchSolanaPoolDetails, resolveCoinGeckoConfig } from '@/lib/coingecko';
import { horizons, tolerance, type Snapshot } from '@/lib/signalReport';

function metric(value: unknown) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export async function captureDueSnapshots(now = Date.now(), load = fetchSolanaPoolDetails) {
  const rows = await postgres.prepare(`SELECT s.id,s.mint,s.pool,h.hours,s.observed_at+h.hours*3600000 AS due
    FROM unnest(?::int[]) h(hours) JOIN token_monitor.radar_signals s
      ON s.observed_at > ?::bigint-h.hours*3600000 AND s.observed_at <= ?::bigint-h.hours*3600000
    WHERE s.source = ? AND NOT EXISTS (SELECT 1 FROM token_monitor.radar_snapshots p
      WHERE p.signal_id=s.id AND p.hours=h.hours)
    ORDER BY due LIMIT 20`).all(horizons, now - tolerance, now, resolveCoinGeckoConfig().dataSource) as
      Array<{ id: number; mint: string; pool: string; hours: number; due: number }>;

  const snapshots: (Snapshot & { signal_id: number })[] = [];
  const pools = new Map<string, Awaited<ReturnType<typeof load>> | null>();
  for (const { id, mint, pool, hours, due } of rows) {
    if (!pools.has(pool)) {
      try { pools.set(pool, await load(pool, true)); }
      catch (error) {
        if (axios.isAxiosError(error) && error.response?.status === 429) break;
        if (!axios.isAxiosError(error) || error.response?.status !== 404) continue;
        pools.set(pool, null);
      }
    }
    const result = pools.get(pool);
    const observed_at = result?.fetchedAt ?? Date.now();
    if (observed_at < due || observed_at >= due + tolerance) continue;
    const data = result?.data;
    if (result && (data?.attributes?.address !== pool ||
        data.relationships?.base_token?.data?.id !== 'solana_' + mint)) continue;
    const price_usd = metric(data?.attributes.base_token_price_usd);
    if (result && !price_usd) continue;
    snapshots.push({ signal_id: id, hours, observed_at, status: result ? 'observed' : 'pool_unavailable',
      price_usd, volume_24h_usd: metric(data?.attributes.volume_usd?.h24),
      reserve_usd: metric(data?.attributes.reserve_in_usd) });
  }
  if (snapshots.length) await postgres.prepare(`INSERT INTO token_monitor.radar_snapshots
    SELECT * FROM jsonb_populate_recordset(NULL::token_monitor.radar_snapshots, ?::jsonb)
    ON CONFLICT DO NOTHING`).run(JSON.stringify(snapshots));
}
