import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import type { CgTokenResource } from '@/types/coingecko';

let db: Database.Database | null = null;
function database(): Database.Database {
  if (db) return db;
  const directory = process.env.TOKEN_MONITOR_DATA_DIR ? path.resolve(process.env.TOKEN_MONITOR_DATA_DIR) : path.join(process.cwd(), 'data');
  fs.mkdirSync(directory, { recursive: true });
  db = new Database(path.join(directory, 'observations.sqlite'));
  db.pragma('journal_mode = WAL');
  db.exec(`CREATE TABLE IF NOT EXISTS token_observations (
    mint TEXT NOT NULL, source TEXT NOT NULL, observed_at INTEGER NOT NULL,
    price_usd REAL, reserve_usd REAL, volume_24h_usd REAL,
    PRIMARY KEY(mint, source, observed_at)
  ); CREATE INDEX IF NOT EXISTS token_observations_window ON token_observations(mint, observed_at);`);
  return db;
}
function numberOrNull(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

/** Store only provider observations, preserving the upstream fetch timestamp. */
export function recordTokenObservations(tokens: CgTokenResource[], source: string, observedAt: number): void {
  if (!Number.isFinite(observedAt)) throw new Error('Observation time is required');
  const connection = database();
  const insert = connection.prepare(`INSERT OR IGNORE INTO token_observations
    (mint, source, observed_at, price_usd, reserve_usd, volume_24h_usd)
    VALUES (@mint, @source, @observedAt, @priceUsd, @reserveUsd, @volume24hUsd)`);
  connection.transaction(() => {
    for (const token of tokens) {
      const attrs = token.attributes;
      if (!attrs?.address) continue;
      const priceUsd = numberOrNull(attrs.price_usd);
      const reserveUsd = numberOrNull(attrs.total_reserve_in_usd);
      const volume24hUsd = numberOrNull(attrs.volume_usd?.h24);
      if (priceUsd === null && reserveUsd === null && volume24hUsd === null) continue;
      insert.run({ mint: attrs.address, source, observedAt, priceUsd, reserveUsd, volume24hUsd });
    }
  })();
}

/** Completeness describes observed price samples only, not continuous market history. */
export function getTokenObservationCoverage(mint: string, from: number, to: number, maxGapMs: number) {
  if (![from, to, maxGapMs].every(Number.isFinite) || from >= to || maxGapMs <= 0) throw new Error('Invalid observation window');
  const rows = database().prepare(`SELECT observed_at AS observedAt, source FROM token_observations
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
    complete: !truncated && samples.length >= 2 && largestGapMs <= maxGapMs, truncated,
    methodology: 'Price observations collected only when this application requests token data; completeness is measured against the requested maximum gap and does not establish continuous trade history.' };
}


/** Never derive a historical summary unless the requested sampling gate passes. */
export function summarizeTokenObservations(mint: string, from: number, to: number, maxGapMs: number) {
  const coverage = getTokenObservationCoverage(mint, from, to, maxGapMs);
  if (!coverage.complete) return { coverage, summary: null };
  const rows = database().prepare(`SELECT observed_at AS observedAt, price_usd AS priceUsd, source FROM token_observations
    WHERE mint = ? AND observed_at >= ? AND observed_at <= ? AND price_usd IS NOT NULL AND price_usd > 0
    ORDER BY observed_at ASC LIMIT 10000`).all(mint, from, to) as Array<{ observedAt: number; priceUsd: number; source: string }>;
  const first = rows[0]; const last = rows[rows.length - 1];
  return { coverage, summary: { first, last, sampledLowUsd: Math.min(...rows.map((row) => row.priceUsd)),
    sampledHighUsd: Math.max(...rows.map((row) => row.priceUsd)), priceChangePct: (last.priceUsd / first.priceUsd - 1) * 100 } };
}
