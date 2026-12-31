import http from 'node:http';
import https from 'node:https';
import axios from 'axios';
import { recordTokenObservations } from '@/lib/observationDb';
import { safeErrorDetails } from '@/lib/safeError';
import {
  CgDexResource,
  CgIncludedResource,
  CgJsonApiResponse,
  CgOhlcvResponse,
  CgPoolResource,
  CgTokenResource,
} from '@/types/coingecko';

export type CoinGeckoDataSource =
  | 'coingecko-pro'
  | 'coingecko-demo'
  | 'geckoterminal-public';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  fetchedAt: number;
}

const httpAgent = new http.Agent({ keepAlive: true, maxSockets: 32 });
const httpsAgent = new https.Agent({ keepAlive: true, maxSockets: 32 });

interface StaleCacheEntry<T> {
  value: T;
  fetchedAt: number;
  expiresAt: number;
  staleExpiresAt: number;
}

const globalForCache = globalThis as unknown as {
  __cgMemoryCache?: Map<string, CacheEntry<unknown>>;
  __cgStaleCache?: Map<string, StaleCacheEntry<unknown>>;
  __cgInFlight?: Map<string, Promise<{ data: unknown; cached: boolean; expiresAt: number; fetchedAt: number }>>;
  __cgBackgroundRefreshes?: Set<string>;
  __cgCooldowns?: Map<string, { until: number; error: unknown }>;
};

const memoryCache: Map<string, CacheEntry<unknown>> =
  globalForCache.__cgMemoryCache ?? new Map<string, CacheEntry<unknown>>();
globalForCache.__cgMemoryCache = memoryCache;

const staleCache: Map<string, StaleCacheEntry<unknown>> =
  globalForCache.__cgStaleCache ?? new Map<string, StaleCacheEntry<unknown>>();
globalForCache.__cgStaleCache = staleCache;

const inFlight = globalForCache.__cgInFlight ?? new Map<string, Promise<{ data: unknown; cached: boolean; expiresAt: number; fetchedAt: number }>>();
const backgroundRefreshes = globalForCache.__cgBackgroundRefreshes ?? new Set<string>();
const cooldowns = globalForCache.__cgCooldowns ?? new Map<string, { until: number; error: unknown }>();
globalForCache.__cgInFlight = inFlight;
globalForCache.__cgBackgroundRefreshes = backgroundRefreshes;
globalForCache.__cgCooldowns = cooldowns;

function providerBucket(headers: Record<string, string>): string {
  return headers['x-cg-pro-api-key'] ? 'pro' : headers['x-cg-demo-api-key'] ? 'demo' : 'public';
}

function retryAfterMs(value: unknown, now: number): number {
  if (typeof value !== 'string' && typeof value !== 'number') return 60_000;
  const seconds = Number(value);
  const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(String(value)) - now;
  return Number.isFinite(delay) ? Math.max(1000, Math.min(300_000, delay)) : 60_000;
}

function isProviderCoolingDown(headers: Record<string, string>): boolean {
  const cooldown = cooldowns.get(providerBucket(headers));
  return Boolean(cooldown && cooldown.until > Date.now());
}

export function providerErrorHeaders(status: number) {
  const headers: Record<string, string> = { 'Cache-Control': 'no-store' };
  if (status === 429) {
    const until = cooldowns.get(providerBucket(resolveCoinGeckoConfig().headers))?.until;
    headers['Retry-After'] = String(until ? Math.max(1, Math.ceil((until - Date.now()) / 1000)) : 60);
  }
  return headers;
}

async function requestCoinGecko<T>(url: string, headers: Record<string, string>, attempt = 0): Promise<{data:T}> {
  const bucket = providerBucket(headers);
  const cooldown = cooldowns.get(bucket);
  if (cooldown && cooldown.until > Date.now()) throw cooldown.error;
  if (cooldown) cooldowns.delete(bucket);
  try {
    return await axios.get<T>(url, { headers, timeout: 12000, httpAgent, httpsAgent });
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 429) {
      const now = Date.now();
      const until = now + retryAfterMs(error.response.headers?.['retry-after'], now);
      if ((cooldowns.get(bucket)?.until ?? 0) < until) cooldowns.set(bucket, { until, error });
    } else if (axios.isAxiosError(error) && attempt < 2 &&
      ([502, 503, 504].includes(error.response?.status ?? 0) || ['ECONNRESET', 'EAI_AGAIN'].includes(error.code ?? ''))) {
      await new Promise(resolve => setTimeout(resolve, 250 * 2 ** attempt + Math.random() * 100));
      return requestCoinGecko<T>(url, headers, attempt + 1);
    }
    throw error;
  }
}

export const RADAR_CACHE_TTL_MS = 4 * 60 * 1000; // 4 minutes (within 3-5 min window)
export const WALLET_CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes (within 60-180 sec window)

export function getCachedValue<T>(key: string): { value: T; expiresAt: number; fetchedAt: number } | null {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (Date.now() >= entry.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  // Refresh insertion order so active entries survive bounded-cache eviction.
  memoryCache.delete(key);
  memoryCache.set(key, entry);
  return { value: entry.value as T, expiresAt: entry.expiresAt, fetchedAt: entry.fetchedAt };
}

export function setCachedValue<T>(key: string, value: T, ttlMs: number): number {
  const fetchedAt = Date.now();
  const expiresAt = fetchedAt + ttlMs;
  memoryCache.set(key, { value, expiresAt, fetchedAt });

  // Opportunistic cleanup to keep memory bounded
  if (memoryCache.size > 300) {
    const now = Date.now();
    for (const [k, v] of memoryCache.entries()) {
      if (now > v.expiresAt) memoryCache.delete(k);
    }
    while (memoryCache.size > 300) {
      const oldest = memoryCache.keys().next().value;
      if (oldest === undefined) break;
      memoryCache.delete(oldest);
    }
  }
  if (ttlMs > 0) {
    const staleExpiresAt = fetchedAt + Math.max(ttlMs * 6, 30 * 60 * 1000);
    staleCache.delete(key);
    staleCache.set(key, { value, fetchedAt, expiresAt, staleExpiresAt });
    if (staleCache.size > 300) {
      const now = Date.now();
      for (const [k, v] of staleCache.entries()) {
        if (now > v.staleExpiresAt) staleCache.delete(k);
      }
      while (staleCache.size > 300) {
        const oldest = staleCache.keys().next().value;
        if (oldest === undefined) break;
        staleCache.delete(oldest);
      }
    }
  }
  return expiresAt;
}

export function clearCoinGeckoCache(): void {
  memoryCache.clear();
  staleCache.clear();
  backgroundRefreshes.clear();
  cooldowns.clear();
}

export function resolveCoinGeckoConfig(): {
  dataSource: CoinGeckoDataSource;
  onchainBaseUrl: string;
  mainBaseUrl: string;
  headers: Record<string, string>;
} {
  const proKey = process.env.COINGECKO_PRO_API_KEY?.trim();
  const demoKey = process.env.COINGECKO_DEMO_API_KEY?.trim();
  const genericKey = process.env.COINGECKO_API_KEY?.trim();
  const plan = (process.env.COINGECKO_API_PLAN || '').trim().toLowerCase();

  if (proKey || (genericKey && plan !== 'demo')) {
    const key = proKey || genericKey!;
    return {
      dataSource: 'coingecko-pro',
      onchainBaseUrl: 'https://pro-api.coingecko.com/api/v3/onchain',
      mainBaseUrl: 'https://pro-api.coingecko.com/api/v3',
      headers: {
        'x-cg-pro-api-key': key,
        Accept: 'application/json',
      },
    };
  }

  if (demoKey || (genericKey && plan === 'demo')) {
    const key = demoKey || genericKey!;
    return {
      dataSource: 'coingecko-demo',
      onchainBaseUrl: 'https://api.coingecko.com/api/v3/onchain',
      mainBaseUrl: 'https://api.coingecko.com/api/v3',
      headers: {
        'x-cg-demo-api-key': key,
        Accept: 'application/json',
      },
    };
  }

  // Public fallback when no CoinGecko API key is configured locally
  return {
    dataSource: 'geckoterminal-public',
    onchainBaseUrl: 'https://api.geckoterminal.com/api/v2',
    mainBaseUrl: 'https://api.coingecko.com/api/v3',
    headers: {
      Accept: 'application/json',
    },
  };
}

// Launchpads waits for current data on a minute cadence. Other consumers retain
// their normal cache lifetimes and stale-while-revalidate behavior.
type CacheMode = boolean | 'launchpads';
export const LAUNCHPAD_FRESH_MS = 55_000;

async function fetchJsonWithCache<T>(
  cacheKey: string,
  url: string,
  headers: Record<string, string>,
  ttlMs: number,
  bypassCache: CacheMode = false
): Promise<{ data: T; cached: boolean; expiresAt: number; fetchedAt: number }> {
  if (bypassCache === 'launchpads') {
    const cached = getCachedValue<T>(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < LAUNCHPAD_FRESH_MS) {
      return { data: cached.value, cached: true, expiresAt: cached.expiresAt, fetchedAt: cached.fetchedAt };
    }
    try {
      return await fetchJsonWithCache<T>(cacheKey, url, headers, ttlMs, true);
    } catch (error) {
      const stale = staleCache.get(cacheKey);
      if (!stale || Date.now() >= stale.staleExpiresAt) throw error;
      return { data: stale.value as T, cached: true, expiresAt: stale.expiresAt, fetchedAt: stale.fetchedAt };
    }
  }
  if (!bypassCache) {
    const cached = getCachedValue<T>(cacheKey);
    if (cached) {
      return { data: cached.value, cached: true, expiresAt: cached.expiresAt, fetchedAt: cached.fetchedAt };
    }

    const stale = staleCache.get(cacheKey);
    if (stale && Date.now() < stale.staleExpiresAt) {
      if (!backgroundRefreshes.has(cacheKey) && !inFlight.has(cacheKey) && !isProviderCoolingDown(headers)) {
        backgroundRefreshes.add(cacheKey);
        void (async () => {
          try {
            const response = await requestCoinGecko<T>(url, headers);
            setCachedValue(cacheKey, response.data, ttlMs);
          } catch {
            // Keep serving stale entry until upstream recovers.
          } finally {
            backgroundRefreshes.delete(cacheKey);
          }
        })();
      }
      return {
        data: stale.value as T,
        cached: true,
        expiresAt: stale.expiresAt,
        fetchedAt: stale.fetchedAt,
      };
    }
  }

  const pending = inFlight.get(cacheKey);
  if (pending) return pending as Promise<{ data: T; cached: boolean; expiresAt: number; fetchedAt: number }>;

  const request = (async () => {
    const response = await requestCoinGecko<T>(url, headers);
    const expiresAt = setCachedValue(cacheKey, response.data, ttlMs);
    return { data: response.data, cached: false, expiresAt, fetchedAt: expiresAt - ttlMs };
  })();
  inFlight.set(cacheKey, request);
  try { return await request; }
  finally { if (inFlight.get(cacheKey) === request) inFlight.delete(cacheKey); }
}

export function buildIncludedMaps(included?: CgIncludedResource[]): {
  tokensById: Map<string, CgTokenResource>;
  dexesById: Map<string, CgDexResource>;
} {
  const tokensById = new Map<string, CgTokenResource>();
  const dexesById = new Map<string, CgDexResource>();

  if (!included) return { tokensById, dexesById };

  for (const item of included) {
    if (item.type === 'token') {
      tokensById.set(item.id, item as CgTokenResource);
    } else if (item.type === 'dex') {
      dexesById.set(item.id, item as CgDexResource);
    }
  }

  return { tokensById, dexesById };
}

/** Coin IDs and platform mappings change slowly; share a bounded one-hour cache. */
export async function fetchCoinGeckoCoinList<T>(bypassCache = false): Promise<T[]> {
  const cfg = resolveCoinGeckoConfig();
  const result = await fetchJsonWithCache<T[]>(`cg:${cfg.dataSource}:coins_list`, `${cfg.mainBaseUrl}/coins/list?include_platform=true`, cfg.headers, 60 * 60 * 1000, bypassCache);
  if (!Array.isArray(result.data)) throw new Error('CoinGecko coin registry response is invalid');
  return result.data;
}

export async function fetchSolanaNewPools(
  page = 1,
  bypassCache: CacheMode = false
): Promise<CgJsonApiResponse<CgPoolResource[]> & { fetchedAt: number }> {
  const cfg = resolveCoinGeckoConfig();
  const url = `${cfg.onchainBaseUrl}/networks/solana/new_pools?include=base_token,quote_token,dex&page=${page}`;
  const { data, fetchedAt } = await fetchJsonWithCache<CgJsonApiResponse<CgPoolResource[]>>(
    `cg:${cfg.dataSource}:new_pools:${page}`,
    url,
    cfg.headers,
    RADAR_CACHE_TTL_MS,
    bypassCache
  );
  return { ...data, fetchedAt };
}

export async function fetchSolanaTrendingPools(
  page = 1,
  bypassCache: CacheMode = false
): Promise<CgJsonApiResponse<CgPoolResource[]> & { fetchedAt: number }> {
  const cfg = resolveCoinGeckoConfig();
  const url = `${cfg.onchainBaseUrl}/networks/solana/trending_pools?include=base_token,quote_token,dex&page=${page}`;
  const { data, fetchedAt } = await fetchJsonWithCache<CgJsonApiResponse<CgPoolResource[]>>(
    `cg:${cfg.dataSource}:trending_pools:${page}`,
    url,
    cfg.headers,
    RADAR_CACHE_TTL_MS,
    bypassCache
  );
  return { ...data, fetchedAt };
}

export async function fetchSolanaDexPools(dex: string, page = 1) {
  const cfg = resolveCoinGeckoConfig();
  const url = cfg.onchainBaseUrl + '/networks/solana/dexes/' + encodeURIComponent(dex) + '/pools?include=base_token,quote_token,dex&page=' + page;
  const { data, fetchedAt } = await fetchJsonWithCache<CgJsonApiResponse<CgPoolResource[]>>(
    'cg:' + cfg.dataSource + ':dex_pools:' + dex + ':' + page, url, cfg.headers, RADAR_CACHE_TTL_MS, 'launchpads'
  );
  return { ...data, fetchedAt };
}

export async function fetchSolanaPoolDetails(
  poolAddress: string,
  bypassCache = false
): Promise<CgJsonApiResponse<CgPoolResource> & { fetchedAt: number }> {
  const cfg = resolveCoinGeckoConfig();
  const url = `${cfg.onchainBaseUrl}/networks/solana/pools/${encodeURIComponent(poolAddress)}?include=base_token,quote_token,dex`;
  const { data, fetchedAt } = await fetchJsonWithCache<CgJsonApiResponse<CgPoolResource>>(
    `cg:${cfg.dataSource}:pool:${poolAddress}`,
    url,
    cfg.headers,
    RADAR_CACHE_TTL_MS,
    bypassCache
  );
  return { ...data, fetchedAt };
}

export async function fetchStockBars(pool: string, mint: string) {
  const cfg = resolveCoinGeckoConfig();
  const url = cfg.onchainBaseUrl + '/networks/solana/pools/' + encodeURIComponent(pool) +
    '/ohlcv/minute?aggregate=15&limit=673&currency=usd&token=' + encodeURIComponent(mint);
  return fetchJsonWithCache<CgOhlcvResponse>('stock-bars:' + cfg.dataSource + ':' + pool + ':' + mint,
    url, cfg.headers, WALLET_CACHE_TTL_MS);
}

export async function fetchSolanaPoolOhlcvHour(
  poolAddress: string,
  limit = 12,
  aggregate = 1,
  bypassCache = false,
  token = 'base'
): Promise<CgOhlcvResponse & { fetchedAt: number }> {
  const cfg = resolveCoinGeckoConfig();
  const url = `${cfg.onchainBaseUrl}/networks/solana/pools/${encodeURIComponent(poolAddress)}/ohlcv/hour?aggregate=${aggregate}&limit=${limit}&token=${encodeURIComponent(token)}&currency=usd`;
  const { data, fetchedAt } = await fetchJsonWithCache<CgOhlcvResponse>(
    `cg:${cfg.dataSource}:ohlcv:${poolAddress}:${aggregate}:${limit}:${token}`,
    url,
    cfg.headers,
    RADAR_CACHE_TTL_MS,
    bypassCache
  );
  return { ...data, fetchedAt };
}

export async function fetchSolanaPoolOhlcvDay(
  poolAddress: string,
  limit = 30,
  aggregate = 1,
  bypassCache = false,
  token = 'base'
): Promise<CgOhlcvResponse & { fetchedAt: number }> {
  const cfg = resolveCoinGeckoConfig();
  const url = `${cfg.onchainBaseUrl}/networks/solana/pools/${encodeURIComponent(poolAddress)}/ohlcv/day?aggregate=${aggregate}&limit=${limit}&token=${encodeURIComponent(token)}&currency=usd`;
  const { data, fetchedAt } = await fetchJsonWithCache<CgOhlcvResponse>(
    `cg:${cfg.dataSource}:ohlcv_day:${poolAddress}:${aggregate}:${limit}:${token}`,
    url,
    cfg.headers,
    RADAR_CACHE_TTL_MS,
    bypassCache
  );
  return { ...data, fetchedAt };
}

export async function fetchSolanaTokensMulti(
  addresses: string[],
  bypassCache: CacheMode = false
): Promise<{
  tokens: CgTokenResource[];
  includedPools: Map<string, CgPoolResource>;
  dataSource: CoinGeckoDataSource;
  fetchedAt: number | null;
}> {
  const cfg = resolveCoinGeckoConfig();
  const uniqueAddresses = Array.from(new Set(addresses.filter(Boolean)));
  // Keep caller priority (e.g. native SOL) in one batch. Sort larger sets for stable cache boundaries.
  if (uniqueAddresses.length > 30) uniqueAddresses.sort();
  const allTokens: CgTokenResource[] = [];
  const includedPools = new Map<string, CgPoolResource>();
  let fetchedAt: number | null = null;

  // CoinGecko /tokens/multi/{addresses} supports up to 30 addresses per call; fetch chunks concurrently.
  const chunks: string[][] = [];
  for (let i = 0; i < uniqueAddresses.length; i += 30) {
    chunks.push(uniqueAddresses.slice(i, i + 30));
  }
  const chunkResults: Array<{ data: CgJsonApiResponse<CgTokenResource[]>; fetchedAt: number }> = [];
  for (let i = 0; i < chunks.length; i += 3) {
    const batch = chunks.slice(i, i + 3);
    const settled = await Promise.all(
      batch.map((chunk) => {
        const joined = chunk.join(',');
        const url = `${cfg.onchainBaseUrl}/networks/solana/tokens/multi/${encodeURIComponent(joined)}?include=top_pools`;
        const cacheKey = `cg:${cfg.dataSource}:tokens_multi:${chunk.slice().sort().join(',')}`;
        return fetchJsonWithCache<CgJsonApiResponse<CgTokenResource[]>>(
          cacheKey,
          url,
          cfg.headers,
          WALLET_CACHE_TTL_MS,
          bypassCache
        );
      })
    );
    chunkResults.push(...settled);
  }

  for (const { data, fetchedAt: chunkFetchedAt } of chunkResults) {
    fetchedAt = fetchedAt === null ? chunkFetchedAt : Math.min(fetchedAt, chunkFetchedAt);
    if (!Array.isArray(data?.data)) throw new Error('Invalid token batch response');
    if (process.env.DATABASE_URL) {
      try { await recordTokenObservations(data.data, cfg.dataSource, chunkFetchedAt); }
      catch (error) { console.warn('Unable to persist token observations:', safeErrorDetails(error)); }
    }
    allTokens.push(...data.data);
    if (Array.isArray(data?.included)) {
      for (const item of data.included) {
        if (item.type === 'pool') {
          includedPools.set(item.id, item as CgPoolResource);
        }
      }
    }
  }

  return {
    tokens: allTokens,
    includedPools,
    dataSource: cfg.dataSource,
    fetchedAt,
  };
}

export async function fetchSolanaTokenPoolsWithMeta(
  tokenAddress: string,
  bypassCache = false
): Promise<{ data: CgJsonApiResponse<CgPoolResource[]>; cached: boolean; expiresAt: number; fetchedAt: number }> {
  const cfg = resolveCoinGeckoConfig();
  const url = `${cfg.onchainBaseUrl}/networks/solana/tokens/${encodeURIComponent(tokenAddress)}/pools?include=base_token,quote_token,dex`;
  return fetchJsonWithCache<CgJsonApiResponse<CgPoolResource[]>>(
    `cg:${cfg.dataSource}:token_pools:${tokenAddress}`,
    url,
    cfg.headers,
    WALLET_CACHE_TTL_MS,
    bypassCache
  );
}

export async function fetchSolanaTokenPools(tokenAddress: string, bypassCache = false): Promise<CgJsonApiResponse<CgPoolResource[]>> {
  return (await fetchSolanaTokenPoolsWithMeta(tokenAddress, bypassCache)).data;
}

export async function fetchSimpleTokenPricesSolanaWithMeta(
  addresses: string[],
  bypassCache = false
): Promise<{ prices: Record<string, SimpleUsdPrice>; fetchedAt: number | null }> {
  const cfg = resolveCoinGeckoConfig();
  if (cfg.dataSource === 'geckoterminal-public') {
    return { prices: {}, fetchedAt: null };
  }
  const uniqueAddresses = Array.from(new Set(addresses.filter(Boolean)));
  if (uniqueAddresses.length === 0) return { prices: {}, fetchedAt: null };

  const merged: Record<string, SimpleUsdPrice> = {};
  let fetchedAt: number | null = null;

  const chunks: string[][] = [];
  for (let i = 0; i < uniqueAddresses.length; i += 30) {
    chunks.push(uniqueAddresses.slice(i, i + 30));
  }

  for (let i = 0; i < chunks.length; i += 3) {
    const batch = chunks.slice(i, i + 3);
    await Promise.all(
      batch.map(async (chunk) => {
        const joined = chunk.join(',');
        const url = `${cfg.mainBaseUrl}/simple/token_price/solana?contract_addresses=${encodeURIComponent(joined)}&vs_currencies=usd&include_last_updated_at=true`;
        const cacheKey = `cg:${cfg.dataSource}:simple_price:${chunk.slice().sort().join(',')}`;
        try {
          const { data, fetchedAt: chunkFetchedAt } = await fetchJsonWithCache<Record<string, SimpleUsdPrice>>(
            cacheKey,
            url,
            cfg.headers,
            WALLET_CACHE_TTL_MS,
            bypassCache
          );
          fetchedAt = fetchedAt === null ? chunkFetchedAt : Math.min(fetchedAt, chunkFetchedAt);
          if (data && typeof data === 'object') {
            for (const [k, v] of Object.entries(data)) {
              merged[k] = v;
            }
          }
        } catch (error) {
          // Non-fatal: coingecko_coin_id in /tokens/multi already indicates listing status
          console.warn('CoinGecko simple/token_price lookup failed (non-fatal):', safeErrorDetails(error));
        }
      })
    );
  }

  return { prices: merged, fetchedAt };
}

export async function fetchSimpleTokenPricesSolana(addresses: string[], bypassCache = false): Promise<Record<string, { usd?: number }>> {
  return (await fetchSimpleTokenPricesSolanaWithMeta(addresses, bypassCache)).prices;
}

interface SimpleUsdPrice {
  usd?: number;
  last_updated_at?: number | null;
}

/** The inactive-pool flag includes the actual last trade time. Quote consumers still enforce freshness. */
export async function fetchSolanaOnchainPrices(addresses: string[], bypassCache: boolean) {
  const cfg = resolveCoinGeckoConfig();
  const sorted = [...new Set(addresses)].sort();
  if (sorted.length === 0) return {};
  const encoded = encodeURIComponent(sorted.join(','));
  const { data } = await fetchJsonWithCache<{
    data?: { attributes?: {
      token_prices?: Record<string, string | null>;
      last_trade_timestamp?: Record<string, string | number | null>;
    } };
  }>(
    `cg:${cfg.dataSource}:onchain_price:${encoded}`,
    `${cfg.onchainBaseUrl}/simple/networks/solana/token_price/${encoded}?include_inactive_source=true`,
    cfg.headers, WALLET_CACHE_TTL_MS, bypassCache,
  );
  return data?.data?.attributes ?? {};
}

export async function fetchSolanaWalletBalancesWithMeta(
  walletAddress: string,
  bypassCache = false,
  page = 1
): Promise<{ data: { data: unknown }; cached: boolean; expiresAt: number; fetchedAt: number }> {
  const cfg = resolveCoinGeckoConfig();
  if (cfg.dataSource === 'geckoterminal-public') {
    throw Object.assign(new Error('CoinGecko Analyst-plan wallet endpoints require an API key'), {
      status: 401,
    });
  }
  const url = `${cfg.onchainBaseUrl}/wallets/${encodeURIComponent(walletAddress)}/balances?networks=solana&sort=value_usd_desc&per_page=100&page=${page}`;
  return fetchJsonWithCache<{ data: unknown }>(
    `cg:${cfg.dataSource}:wallet_balances:${walletAddress}:${page}`,
    url,
    cfg.headers,
    10 * 1000,
    bypassCache
  );
}

export async function fetchSolanaWalletBalances(walletAddress: string, bypassCache = false): Promise<{ data: unknown }> {
  return (await fetchSolanaWalletBalancesWithMeta(walletAddress, bypassCache)).data;
}

export async function fetchSolanaWalletTrades(
  walletAddress: string,
  cursor?: string
): Promise<{ data: unknown }> {
  const cfg = resolveCoinGeckoConfig();
  if (cfg.dataSource === 'geckoterminal-public') {
    throw Object.assign(new Error('CoinGecko Analyst-plan wallet endpoints require an API key'), {
      status: 401,
    });
  }
  const params = new URLSearchParams({ per_page: '100' });
  if (cursor) params.set('cursor', cursor);
  const url = `${cfg.onchainBaseUrl}/networks/solana/wallets/${encodeURIComponent(walletAddress)}/trades?${params.toString()}`;
  const response = await requestCoinGecko<{ data: unknown }>(url, cfg.headers);
  return response.data;
}

export async function fetchSolanaWalletTransfers(
  walletAddress: string,
  cursor?: string
): Promise<{ data: unknown }> {
  const cfg = resolveCoinGeckoConfig();
  if (cfg.dataSource === 'geckoterminal-public') {
    throw Object.assign(new Error('CoinGecko Analyst-plan wallet endpoints require an API key'), {
      status: 401,
    });
  }
  const params = new URLSearchParams({ per_page: '100' });
  if (cursor) params.set('cursor', cursor);
  const url = `${cfg.onchainBaseUrl}/networks/solana/wallets/${encodeURIComponent(walletAddress)}/transfers?${params.toString()}`;
  const response = await requestCoinGecko<{ data: unknown }>(url, cfg.headers);
  return response.data;
}

export async function fetchSolanaWalletPnlWithMeta(
  walletAddress: string,
  bypassCache = false,
  page = 1
): Promise<{ data: { data: unknown }; cached: boolean; expiresAt: number; fetchedAt: number }> {
  const cfg = resolveCoinGeckoConfig();
  if (cfg.dataSource === 'geckoterminal-public') {
    throw Object.assign(new Error('CoinGecko Analyst-plan wallet endpoints require an API key'), {
      status: 401,
    });
  }
  const url = `${cfg.onchainBaseUrl}/wallets/${encodeURIComponent(walletAddress)}/pnl?networks=solana&sort=realized_pnl_usd_desc&per_page=300&page=${page}`;
  return fetchJsonWithCache<{ data: unknown }>(
    `cg:${cfg.dataSource}:wallet_pnl:${walletAddress}:${page}`,
    url,
    cfg.headers,
    60 * 1000,
    bypassCache
  );
}

export async function fetchSolanaWalletPnl(walletAddress: string, bypassCache = false): Promise<{ data: unknown }> {
  return (await fetchSolanaWalletPnlWithMeta(walletAddress, bypassCache)).data;
}

/** Membership is sampled by global 24h volume. Solana activity is measured separately. */
export async function fetchCategoryLeaders(category: string) {
  const { mainBaseUrl, headers, dataSource } = resolveCoinGeckoConfig();
  const url = mainBaseUrl + '/coins/markets?vs_currency=usd&order=volume_desc&per_page=100&category=' + encodeURIComponent(category);
  const result = await fetchJsonWithCache<{ id: string; name: string; symbol: string }[]>(
    'cg:' + dataSource + ':category:' + category, url, headers, 15 * 60000);
  if (!Array.isArray(result.data)) throw new Error('Invalid CoinGecko category response');
  return { leaders: result.data, fetchedAt: result.fetchedAt };
}

export async function marketOverview() {
  const { mainBaseUrl, headers } = resolveCoinGeckoConfig();
  const url = mainBaseUrl + '/coins/markets?vs_currency=usd&ids=solana,bitcoin,ethereum&sparkline=true';
  const { data } = await fetchJsonWithCache<{
    id: string; name: string; symbol: string; image: string; current_price: number; market_cap: number | null; total_volume: number | null;
    last_updated: string; price_change_percentage_24h: number | null;
    sparkline_in_7d?: { price?: number[] };
  }[]>('home:markets:usd', url, headers, RADAR_CACHE_TTL_MS);
  return data.filter(row => ['solana', 'bitcoin', 'ethereum'].includes(row.id) &&
    Number.isFinite(row.current_price) && Number.isFinite(Date.parse(row.last_updated)))
    .map(row => ({
      id: row.id, name: row.name, marketCap: row.market_cap, volume: row.total_volume,
      symbol: row.symbol.toUpperCase(), price: row.current_price, updated: row.last_updated,
      change: Number.isFinite(row.price_change_percentage_24h) ? row.price_change_percentage_24h : null,
      image: row.image?.startsWith('https://coin-images.coingecko.com/') ? row.image : null,
      points: row.sparkline_in_7d?.price?.filter(Number.isFinite) ?? [],
    }));
}

export async function stockSparklines(ids: string[]) {
  const { mainBaseUrl, headers } = resolveCoinGeckoConfig();
  const key = [...new Set(ids)].sort().join(',');
  const { data } = await fetchJsonWithCache<{
    id: string; sparkline_in_7d?: { price?: number[] };
  }[]>('stocks:lines:' + key,
    mainBaseUrl + '/coins/markets?vs_currency=usd&sparkline=true&ids=' + encodeURIComponent(key),
    headers, 15 * 60_000);
  return new Map(data.map(row => [row.id, row.sparkline_in_7d?.price?.filter(p => Number.isFinite(p) && p > 0) ?? []]));
}

export async function marketHistory(id: string): Promise<[number, number][]> {
  const { mainBaseUrl, headers } = resolveCoinGeckoConfig();
  const { data } = await fetchJsonWithCache<{prices: [number, number][]}>(
    'history:usd:30:' + id,
    mainBaseUrl + '/coins/' + encodeURIComponent(id) + '/market_chart?vs_currency=usd&days=30',
    headers, 10 * 60_000);
  const series: [number, number][] = [];
  for (const [time, price] of data.prices) {
    if (Number.isFinite(time) && time > (series.at(-1)?.[0] ?? 0) && Number.isFinite(price) && price > 0)
      series.push([time,price]);
  }
  return series;
}
