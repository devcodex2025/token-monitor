import { postgres } from '@/lib/postgres';
import type { CgTokenResource } from '@/types/coingecko';

function database() { return postgres; }
function numberOrNull(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

/** Store only provider observations, preserving the upstream fetch timestamp. */
export async function recordTokenObservations(tokens: CgTokenResource[], source: string, observedAt: number): Promise<void> {
  if (!Number.isFinite(observedAt)) throw new Error('Observation time is required');
  const rows = tokens.flatMap(token => {
    const attrs = token.attributes;
    if (!attrs?.address) return [];
    const price = numberOrNull(attrs.price_usd);
    const reserve = numberOrNull(attrs.total_reserve_in_usd);
    const volume = numberOrNull(attrs.volume_usd?.h24);
    if (price === null && reserve === null && volume === null) return [];
    return [{ mint: attrs.address, source, observed_at: observedAt, price_usd: price,
      reserve_usd: reserve, volume_24h_usd: volume }];
  });
  if (rows.length) await postgres.prepare(`
    INSERT INTO token_monitor.token_observations
    SELECT * FROM jsonb_populate_recordset(NULL::token_monitor.token_observations, ?::jsonb)
    ON CONFLICT DO NOTHING`).run(JSON.stringify(rows));
}

/** Completeness describes observed price samples only, not continuous market history. */
export async function getTokenObservationCoverage(mint: string, from: number, to: number, maxGapMs: number) {
  if (![from, to, maxGapMs].every(Number.isFinite) || from >= to || maxGapMs <= 0) throw new Error('Invalid observation window');
  const rows = await database().prepare(`SELECT observed_at AS "observedAt", source FROM token_monitor.token_observations
    WHERE mint = ? AND observed_at >= ? AND observed_at <= ? AND price_usd IS NOT NULL AND price_usd > 0
    ORDER BY observed_at ASC LIMIT 10001`).all(mint, from, to) as Array<{ observedAt: number; source: string }>;
  const truncated = rows.length > 10000;
  const samples = truncated ? rows.slice(0, 10000) : rows;
  let largestGapMs = to - from;
  if (samples.length) {
    largestGapMs = Math.max(samples[0].observedAt - from, to - samples[samples.length - 1].observedAt);
    for (let index = 1; index < samples.length; index++) largestGapMs = Math.max(largestGapMs, samples[index].observedAt - samples[index - 1].observedAt);
  }
  return { mint, from, to, maxGapMs, samples: samples.length,
    firstObservedAt: samples[0]?.observedAt ?? null, lastObservedAt: samples[samples.length - 1]?.observedAt ?? null,
    largestGapMs, sources: Array.from(new Set(samples.map((row) => row.source))),
    complete: !truncated && samples.length >= 2 && samples[0].observedAt < samples[samples.length - 1].observedAt && largestGapMs <= maxGapMs, truncated,
    methodology: 'Price observations collected only when this application requests token data; completeness is measured against the requested maximum gap and does not establish continuous trade history.' };
}

/** Never derive a historical summary unless the requested sampling gate passes. */
export async function summarizeTokenObservations(mint: string, from: number, to: number, maxGapMs: number) {
  const coverage = await getTokenObservationCoverage(mint, from, to, maxGapMs);
  if (!coverage.complete) return { coverage, summary: null };
  const rows = await database().prepare(`SELECT observed_at AS "observedAt", price_usd AS "priceUsd", source FROM token_monitor.token_observations
    WHERE mint = ? AND observed_at >= ? AND observed_at <= ? AND price_usd IS NOT NULL AND price_usd > 0
    ORDER BY observed_at ASC LIMIT 10000`).all(mint, from, to) as Array<{ observedAt: number; priceUsd: number; source: string }>;
  const first = rows[0]; const last = rows[rows.length - 1];
  return { coverage, summary: { first, last, sampledLowUsd: Math.min(...rows.map((row) => row.priceUsd)),
    sampledHighUsd: Math.max(...rows.map((row) => row.priceUsd)), priceChangePct: (last.priceUsd / first.priceUsd - 1) * 100 } };
}
