import { postgres } from '@/lib/postgres';
import type { AccumulationRadarResponse } from '@/types/coingecko';
import { validateSolanaAddress } from '@/lib/utils';
import type { Signal } from './signalReport';

export async function recordRadarSignals({ candidates, meta }: AccumulationRadarResponse) {
  const rows = candidates.filter(item => (item.stage === 'strict' || item.stage === 'expanded') &&
    validateSolanaAddress(item.tokenAddress) && validateSolanaAddress(item.poolAddress))
    .map(({ poolAddress, tokenAddress, tokenSymbol, stage, accumulationScore, criteria, metrics, scoreBreakdown, source }) => ({
      pool: poolAddress, mint: tokenAddress, symbol: tokenSymbol.slice(0, 40), stage, score: accumulationScore,
      observed_at: meta.observedAt, source: meta.dataSource, rules: 'radar-2.0',
      price_usd: metrics.priceUsd, volume_24h_usd: metrics.volume24hUsd, reserve_usd: metrics.reserveInUsd,
      evidence: { criteria, metrics, scoreBreakdown, source },
    }));
  if (!rows.length) return 'empty';
  await postgres.prepare(`INSERT INTO token_monitor.radar_signals
    (pool,mint,symbol,stage,score,observed_at,source,rules,price_usd,volume_24h_usd,reserve_usd,evidence)
    SELECT pool,mint,symbol,stage,score,observed_at,source,rules,price_usd,volume_24h_usd,reserve_usd,evidence
    FROM jsonb_populate_recordset(NULL::token_monitor.radar_signals, ?::jsonb)
    ON CONFLICT DO NOTHING`).run(JSON.stringify(rows));
  return 'stored';
}

export async function readSignals(asOf: number, stage = 'all', id?: number) {
  const filter = id ? 's.id = ?' : stage === 'all' ? 'true' : 's.stage = ?';
  return postgres.prepare(`SELECT s.id,s.mint,s.pool,s.symbol,s.rules,s.stage,s.score,s.source,
      s.observed_at,s.price_usd,s.reserve_usd,s.volume_24h_usd,
      ARRAY(SELECT row_to_json(p) FROM token_monitor.radar_snapshots p
        WHERE p.signal_id=s.id AND p.observed_at <= ? ORDER BY hours) AS snapshots
    FROM token_monitor.radar_signals s WHERE s.observed_at <= ? AND ${filter}
    ORDER BY s.observed_at DESC, s.id DESC LIMIT 50`)
    .all(asOf, asOf, ...(id ? [id] : stage === 'all' ? [] : [stage])) as Promise<Signal[]>;
}

export async function signalCounts(asOf: number) {
  return postgres.prepare(`SELECT count(*) AS "all", count(*) FILTER (WHERE stage='strict') AS strict,
    count(*) FILTER (WHERE stage='expanded') AS expanded
    FROM token_monitor.radar_signals WHERE observed_at <= ?`).get(asOf) as Promise<Record<string,number>>;
}
