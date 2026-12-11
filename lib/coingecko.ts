import axios, { AxiosRequestConfig } from 'axios';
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
}

const globalForCache = globalThis as unknown as {
  __cgMemoryCache?: Map<string, CacheEntry<unknown>>;
};

const memoryCache: Map<string, CacheEntry<unknown>> =
  globalForCache.__cgMemoryCache ?? new Map<string, CacheEntry<unknown>>();
globalForCache.__cgMemoryCache = memoryCache;

export const RADAR_CACHE_TTL_MS = 4 * 60 * 1000; // 4 minutes (within 3-5 min window)
export const WALLET_CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes (within 60-180 sec window)

export function getCachedValue<T>(key: string): { value: T; expiresAt: number } | null {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  return { value: entry.value as T, expiresAt: entry.expiresAt };
}

export function setCachedValue<T>(key: string, value: T, ttlMs: number): number {
  const expiresAt = Date.now() + ttlMs;
  memoryCache.set(key, { value, expiresAt });

  // Opportunistic cleanup to keep memory bounded
  if (memoryCache.size > 300) {
    const now = Date.now();
    for (const [k, v] of memoryCache.entries()) {
      if (now > v.expiresAt) {
        memoryCache.delete(k);
      }
    }
  }
  return expiresAt;
}

export function clearCoinGeckoCache(): void {
  memoryCache.clear();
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

async function fetchJsonWithCache<T>(
  cacheKey: string,
  url: string,
  headers: Record<string, string>,
  ttlMs: number,
  bypassCache = false
): Promise<{ data: T; cached: boolean; expiresAt: number }> {
  if (!bypassCache) {
    const cached = getCachedValue<T>(cacheKey);
    if (cached) {
      return { data: cached.value, cached: true, expiresAt: cached.expiresAt };
    }
  }

  const config: AxiosRequestConfig = {
    headers,
    timeout: 15000,
  };

  const response = await axios.get<T>(url, config);
  const expiresAt = setCachedValue(cacheKey, response.data, ttlMs);
  return { data: response.data, cached: false, expiresAt };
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

export async function fetchSolanaNewPools(
  page = 1,
  bypassCache = false
): Promise<CgJsonApiResponse<CgPoolResource[]>> {
  const cfg = resolveCoinGeckoConfig();
  const url = `${cfg.onchainBaseUrl}/networks/solana/new_pools?include=base_token,quote_token,dex&page=${page}`;
  const { data } = await fetchJsonWithCache<CgJsonApiResponse<CgPoolResource[]>>(
    `cg:${cfg.dataSource}:new_pools:${page}`,
    url,
    cfg.headers,
    RADAR_CACHE_TTL_MS,
    bypassCache
  );
  return data;
}

export async function fetchSolanaTrendingPools(
  page = 1,
  bypassCache = false
): Promise<CgJsonApiResponse<CgPoolResource[]>> {
  const cfg = resolveCoinGeckoConfig();
  const url = `${cfg.onchainBaseUrl}/networks/solana/trending_pools?include=base_token,quote_token,dex&page=${page}`;
  const { data } = await fetchJsonWithCache<CgJsonApiResponse<CgPoolResource[]>>(
    `cg:${cfg.dataSource}:trending_pools:${page}`,
    url,
    cfg.headers,
    RADAR_CACHE_TTL_MS,
    bypassCache
  );
  return data;
}

export async function fetchSolanaPoolDetails(
  poolAddress: string,
  bypassCache = false
): Promise<CgJsonApiResponse<CgPoolResource>> {
  const cfg = resolveCoinGeckoConfig();
  const url = `${cfg.onchainBaseUrl}/networks/solana/pools/${encodeURIComponent(poolAddress)}?include=base_token,quote_token,dex`;
  const { data } = await fetchJsonWithCache<CgJsonApiResponse<CgPoolResource>>(
    `cg:${cfg.dataSource}:pool:${poolAddress}`,
    url,
    cfg.headers,
    RADAR_CACHE_TTL_MS,
    bypassCache
  );
  return data;
}

export async function fetchSolanaPoolOhlcvHour(
  poolAddress: string,
  limit = 12,
  aggregate = 1,
  bypassCache = false
): Promise<CgOhlcvResponse> {
  const cfg = resolveCoinGeckoConfig();
  const url = `${cfg.onchainBaseUrl}/networks/solana/pools/${encodeURIComponent(poolAddress)}/ohlcv/hour?aggregate=${aggregate}&limit=${limit}`;
  const { data } = await fetchJsonWithCache<CgOhlcvResponse>(
    `cg:${cfg.dataSource}:ohlcv:${poolAddress}:${aggregate}:${limit}`,
    url,
    cfg.headers,
    RADAR_CACHE_TTL_MS,
    bypassCache
  );
  return data;
}

export async function fetchSolanaPoolOhlcvDay(
  poolAddress: string,
  limit = 30,
  aggregate = 1,
  bypassCache = false
): Promise<CgOhlcvResponse> {
  const cfg = resolveCoinGeckoConfig();
  const url = `${cfg.onchainBaseUrl}/networks/solana/pools/${encodeURIComponent(poolAddress)}/ohlcv/day?aggregate=${aggregate}&limit=${limit}`;
  const { data } = await fetchJsonWithCache<CgOhlcvResponse>(
    `cg:${cfg.dataSource}:ohlcv_day:${poolAddress}:${aggregate}:${limit}`,
    url,
    cfg.headers,
    RADAR_CACHE_TTL_MS,
    bypassCache
  );
  return data;
}

export async function fetchSolanaTokensMulti(
  addresses: string[],
  bypassCache = false
): Promise<{
  tokens: CgTokenResource[];
  includedPools: Map<string, CgPoolResource>;
  dataSource: CoinGeckoDataSource;
}> {
  const cfg = resolveCoinGeckoConfig();
  const uniqueAddresses = Array.from(new Set(addresses.filter(Boolean)));
  const allTokens: CgTokenResource[] = [];
  const includedPools = new Map<string, CgPoolResource>();

  // CoinGecko /tokens/multi/{addresses} supports up to 30 addresses per call
  for (let i = 0; i < uniqueAddresses.length; i += 30) {
    const chunk = uniqueAddresses.slice(i, i + 30);
    const joined = chunk.join(',');
    const url = `${cfg.onchainBaseUrl}/networks/solana/tokens/multi/${encodeURIComponent(joined)}?include=top_pools`;
    const cacheKey = `cg:${cfg.dataSource}:tokens_multi:${chunk.slice().sort().join(',')}`;

    const { data } = await fetchJsonWithCache<CgJsonApiResponse<CgTokenResource[]>>(
      cacheKey,
      url,
      cfg.headers,
      WALLET_CACHE_TTL_MS,
      bypassCache
    );

    if (Array.isArray(data?.data)) {
      allTokens.push(...data.data);
    }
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
  };
}

export async function fetchSolanaTokenPools(
  tokenAddress: string,
  bypassCache = false
): Promise<CgJsonApiResponse<CgPoolResource[]>> {
  const cfg = resolveCoinGeckoConfig();
  const url = `${cfg.onchainBaseUrl}/networks/solana/tokens/${encodeURIComponent(tokenAddress)}/pools?include=base_token,quote_token,dex`;
  const { data } = await fetchJsonWithCache<CgJsonApiResponse<CgPoolResource[]>>(
    `cg:${cfg.dataSource}:token_pools:${tokenAddress}`,
    url,
    cfg.headers,
    WALLET_CACHE_TTL_MS,
    bypassCache
  );
  return data;
}

export async function fetchSimpleTokenPricesSolana(
  addresses: string[],
  bypassCache = false
): Promise<Record<string, { usd?: number }>> {
  const cfg = resolveCoinGeckoConfig();
  if (cfg.dataSource === 'geckoterminal-public') {
    return {};
  }
  const uniqueAddresses = Array.from(new Set(addresses.filter(Boolean)));
  if (uniqueAddresses.length === 0) return {};

  const merged: Record<string, { usd?: number }> = {};

  for (let i = 0; i < uniqueAddresses.length; i += 30) {
    const chunk = uniqueAddresses.slice(i, i + 30);
    const joined = chunk.join(',');
    const url = `${cfg.mainBaseUrl}/simple/token_price/solana?contract_addresses=${encodeURIComponent(joined)}&vs_currencies=usd`;
    const cacheKey = `cg:${cfg.dataSource}:simple_price:${chunk.slice().sort().join(',')}`;

    try {
      const { data } = await fetchJsonWithCache<Record<string, { usd?: number }>>(
        cacheKey,
        url,
        cfg.headers,
        WALLET_CACHE_TTL_MS,
        bypassCache
      );
      if (data && typeof data === 'object') {
        for (const [k, v] of Object.entries(data)) {
          merged[k] = v;
        }
      }
    } catch (error) {
      // Non-fatal: coingecko_coin_id in /tokens/multi already indicates listing status
      console.warn('CoinGecko simple/token_price lookup failed (non-fatal):', error instanceof Error ? error.message : error);
    }
  }

  return merged;
}

export async function fetchSolanaWalletBalances(
  walletAddress: string,
  bypassCache = false
): Promise<{ data: unknown }> {
  const cfg = resolveCoinGeckoConfig();
  if (cfg.dataSource === 'geckoterminal-public') {
    throw Object.assign(new Error('CoinGecko Analyst-plan wallet endpoints require an API key'), {
      status: 401,
    });
  }
  const url = `${cfg.onchainBaseUrl}/wallets/${encodeURIComponent(walletAddress)}/balances?networks=solana&sort=value_usd_desc&per_page=100`;
  const { data } = await fetchJsonWithCache<{ data: unknown }>(
    `cg:${cfg.dataSource}:wallet_balances:${walletAddress}`,
    url,
    cfg.headers,
    10 * 1000,
    bypassCache
  );
  return data;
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
  const response = await axios.get<{ data: unknown }>(url, {
    headers: cfg.headers,
    timeout: 15000,
  });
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
  const response = await axios.get<{ data: unknown }>(url, {
    headers: cfg.headers,
    timeout: 15000,
  });
  return response.data;
}

export async function fetchSolanaWalletPnl(
  walletAddress: string,
  bypassCache = false
): Promise<{ data: unknown }> {
  const cfg = resolveCoinGeckoConfig();
  if (cfg.dataSource === 'geckoterminal-public') {
    throw Object.assign(new Error('CoinGecko Analyst-plan wallet endpoints require an API key'), {
      status: 401,
    });
  }
  const url = `${cfg.onchainBaseUrl}/wallets/${encodeURIComponent(walletAddress)}/pnl?networks=solana&sort=realized_pnl_usd_desc&per_page=300`;
  const { data } = await fetchJsonWithCache<{ data: unknown }>(
    `cg:${cfg.dataSource}:wallet_pnl:${walletAddress}`,
    url,
    cfg.headers,
    60 * 1000,
    bypassCache
  );
  return data;
}
