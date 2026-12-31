import { buildIncludedMaps, fetchSolanaDexPools, fetchSolanaNewPools, fetchSolanaTokensMulti, fetchSolanaTrendingPools, resolveCoinGeckoConfig } from './coingecko';
import { exchanges, launchGroups, observedPools, venues } from './launchpads';
import type { CgPoolResource } from '@/types/coingecko';

export type PoolKind = 'launchpads' | 'liquidity';
export type SampleMode = 'both' | 'new' | 'trending';
const sources = { new: fetchSolanaNewPools, trending: fetchSolanaTrendingPools };
const pageSize = 20;

// Keep provider concurrency bounded and retain successful pages during a partial outage.
async function batches<T>(jobs: (() => Promise<T>)[]) {
  const results: (T | null)[] = [];
  for (let i = 0; i < jobs.length; i += 4) {
    results.push(...await Promise.all(jobs.slice(i, i + 4).map(job => job().catch(() => null))));
  }
  return results;
}

export async function poolSample(mode: SampleMode, kind: PoolKind) {
  const allowed = kind === 'launchpads' ? venues : exchanges;
  const limit = kind === 'launchpads' ? 500 : 200;
  const maxPages = resolveCoinGeckoConfig().dataSource === 'coingecko-pro' ? 25 : 10;
  const networkPages = mode === 'both' ? 2 : Math.min(Math.ceil(limit / pageSize), maxPages);
  const lists = mode === 'both' ? (['new', 'trending'] as const) : [mode];
  const jobs = lists.flatMap(key => Array.from({ length: networkPages }, (_, i) => ({
    key: key as string, load: () => sources[key](i + 1, 'launchpads'),
  })));
  if (mode === 'both') {
    const depth = kind === 'launchpads' ? Math.ceil(limit / (pageSize * allowed.size)) : 1;
    for (let page = 1; page <= depth; page++) {
      for (const [id, key] of allowed) {
        jobs.push({ key, load: () => fetchSolanaDexPools(id, page) });
      }
    }
  }
  const results = await batches(jobs.map(job => job.load));
  const coverage = new Map<string, { key: string; fetchedAt: number | null; loaded: number; requested: number }>();
  const included = [];
  const bySource = new Map<string, CgPoolResource[]>();
  for (const [i, result] of results.entries()) {
    const { key } = jobs[i];
    const source = coverage.get(key) ?? { key, loaded: 0, requested: 0, fetchedAt: null };
    source.requested++;
    if (Array.isArray(result?.data)) {
      source.loaded++;
      source.fetchedAt = Math.min(source.fetchedAt ?? Infinity, result.fetchedAt);
      included.push(...(result.included ?? []));
      const rows = bySource.get(key) ?? [];
      rows.push(...result.data.filter(p => allowed.has(p.relationships?.dex?.data?.id ?? '')));
      bySource.set(key, rows);
    }
    coverage.set(key, source);
  }
  // Take the highest ranked pools from every source before applying the shared limit.
  const listsByRank = Array.from(bySource.values());
  const depth = Math.max(0, ...listsByRank.map(rows => rows.length));
  const ranked = Array.from({ length: depth }, (_, i) => listsByRank.flatMap(rows => rows[i] ?? []));
  const pools = observedPools(ranked.flat()).slice(0, limit);
  const classified = pools.filter(p => venues.has(p.dex));
  const mints = Array.from(new Set(classified.flatMap(p => p.mint ? [p.mint] : []))).sort();
  const chunks = [];
  for (let i = 0; i < mints.length; i += 30) {
    const addresses = mints.slice(i, i + 30);
    chunks.push(() => fetchSolanaTokensMulti(addresses, 'launchpads'));
  }
  const details = await batches(chunks);
  const times = details.flatMap(d => d?.fetchedAt ? [d.fetchedAt] : []);
  const { tokensById } = buildIncludedMaps(included);
  const groups = launchGroups(pools, details.flatMap(d => d?.tokens ?? []), Array.from(tokensById.values()));
  return {
    groups, limit, networkPages, coverage: Array.from(coverage.values()), total: pools.length,
    partialDetails: details.includes(null),
    tokenTime: times.length ? Math.min(...times) : null,
  };
}
