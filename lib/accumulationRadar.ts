import { recordRadarSignals } from '@/lib/signalHistory';
import { safeErrorDetails } from '@/lib/safeError';
import {
  buildIncludedMaps,
  fetchSolanaNewPools,
  fetchSolanaPoolDetails,
  fetchSolanaPoolOhlcvHour,
  fetchSolanaTrendingPools,
  getCachedValue,
  RADAR_CACHE_TTL_MS,
  resolveCoinGeckoConfig,
  setCachedValue,
} from '@/lib/coingecko';
import {
  AccumulationCriteriaStatus,
  AccumulationRadarResponse,
  AccumulationSignalItem,
  AccumulationTier,
  CgDexResource,
  CgOhlcvTuple,
  CgPoolResource,
  CgTokenResource,
} from '@/types/coingecko';

export const DEFAULT_MIN_LIQUIDITY_USD = 15_000;
export const DEFAULT_MAX_LIQUIDITY_USD = 500_000;
export const MAX_WASH_TRADING_VOL_RESERVE_RATIO = 15;
export const MIN_BUY_SELL_RATIO_1H = 1.35;
export const MIN_BUYER_SELLER_RATIO_6H = 1.25;
export const MIN_VOLUME_ACCELERATION_RATIO = 1.5;
export const MIN_PRICE_DRIFT_6H_PCT = -5;
export const MAX_PRICE_DRIFT_6H_PCT = 25;

// Major quote tokens that should not be flagged as long-tail base tokens when paired only with each other
const MAJOR_SOLANA_MINTS = new Set([
  'So11111111111111111111111111111111111111112', // WSOL
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', // USDC
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', // USDT
]);

function toFiniteNumber(value: string | number | null | undefined, fallback = 0): number {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return fallback;
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function computeVolumeAccelerationFromCandles(candles: CgOhlcvTuple[]): {
  avgHourlyVolLast3h: number;
  avgHourlyVolPrev9h: number;
  volumeAccelerationRatio: number;
  volumeSurgePct: number;
  candleCount: number;
  complete: boolean;
} {
  if (!Array.isArray(candles) || candles.length === 0) {
    return {
      avgHourlyVolLast3h: 0,
      avgHourlyVolPrev9h: 0,
      volumeAccelerationRatio: 0,
      volumeSurgePct: 0,
      candleCount: 0,
      complete: false,
    };
  }

  // Sort chronologically by unix timestamp ascending
  const sorted = [...candles]
    .filter((c) => Array.isArray(c) && c.length >= 6)
    .sort((a, b) => Number(a[0]) - Number(b[0]));

  const last12 = sorted.slice(-12);
  const complete = last12.length === 12 && last12.every((candle, index) =>
    candle[0] != null && candle[5] != null && Number.isFinite(Number(candle[0])) && Number.isFinite(Number(candle[5])) && Number(candle[5]) >= 0 &&
    (index === 0 || Number(candle[0]) - Number(last12[index - 1][0]) === 3600));
  if (!complete) {
    const avg =
      sorted.reduce((sum, c) => sum + Math.max(0, Number(c[5]) || 0), 0) /
      Math.max(sorted.length, 1);
    return {
      avgHourlyVolLast3h: avg,
      avgHourlyVolPrev9h: 0,
      volumeAccelerationRatio: 0,
      volumeSurgePct: 0,
      candleCount: sorted.length,
      complete: false,
    };
  }

  const recentSlice = last12.slice(-3);
  const previousSlice = last12.slice(0, 9);

  const avgHourlyVolLast3h =
    recentSlice.reduce((sum, c) => sum + Math.max(0, Number(c[5]) || 0), 0) /
    recentSlice.length;
  const avgHourlyVolPrev9h =
    previousSlice.reduce((sum, c) => sum + Math.max(0, Number(c[5]) || 0), 0) /
    previousSlice.length;

  const volumeAccelerationRatio =
    avgHourlyVolPrev9h > 0 ? avgHourlyVolLast3h / avgHourlyVolPrev9h : 0;
  const volumeSurgePct =
    avgHourlyVolPrev9h > 0 ? (volumeAccelerationRatio - 1) * 100 : 0;

  return {
    avgHourlyVolLast3h,
    avgHourlyVolPrev9h,
    volumeAccelerationRatio,
    volumeSurgePct,
    candleCount: sorted.length,
    complete: avgHourlyVolPrev9h > 0,
  };
}

export function scorePoolAccumulation(params: {
  pool: CgPoolResource;
  candles: CgOhlcvTuple[];
  baseToken?: CgTokenResource;
  dex?: CgDexResource;
  source: 'new_pools' | 'trending_pools' | 'both';
  minLiquidityUsd?: number;
  maxLiquidityUsd?: number;
}): AccumulationSignalItem {
  const {
    pool,
    candles,
    baseToken,
    dex,
    source,
    minLiquidityUsd = DEFAULT_MIN_LIQUIDITY_USD,
    maxLiquidityUsd = DEFAULT_MAX_LIQUIDITY_USD,
  } = params;

  const attrs = pool.attributes;
  const tx = attrs.transactions || {};
  const validFlow = (value: typeof tx.h1) => Boolean(value && ['buys', 'sells', 'buyers', 'sellers'].every((key) => {
    const n = value[key as keyof typeof value]; return Number.isSafeInteger(n) && n >= 0;
  }));
  const flow1hAvailable = validFlow(tx.h1);
  const flow6hAvailable = validFlow(tx.h6);
  const h1 = tx.h1 || { buys: 0, sells: 0, buyers: 0, sellers: 0 };
  const h6 = tx.h6 || { buys: 0, sells: 0, buyers: 0, sellers: 0 };

  const h1Buys = Math.max(0, Number(h1.buys) || 0);
  const h1Sells = Math.max(0, Number(h1.sells) || 0);
  const h1Buyers = Math.max(0, Number(h1.buyers) || 0);
  const h1Sellers = Math.max(0, Number(h1.sellers) || 0);

  const h6Buys = Math.max(0, Number(h6.buys) || 0);
  const h6Sells = Math.max(0, Number(h6.sells) || 0);
  const h6Buyers = Math.max(0, Number(h6.buyers) || 0);
  const h6Sellers = Math.max(0, Number(h6.sellers) || 0);

  const buyPressureRatio1h =
    h1Sells > 0 ? h1Buys / h1Sells : h1Buys > 0 ? h1Buys : 0;
  const buyerSellerRatio6h =
    h6Sellers > 0 ? h6Buyers / h6Sellers : h6Buyers > 0 ? h6Buyers : 0;

  const volStats = computeVolumeAccelerationFromCandles(candles);

  // A shorter or gapped OHLCV range is not a six-hour price change.
  let priceDrift6hPct = toFiniteNumber(attrs.price_change_percentage?.h6, NaN);
  if (!Number.isFinite(priceDrift6hPct)) {
    const last7 = [...candles].filter((c) => Array.isArray(c) && c.length >= 6).sort((a, b) => Number(a[0]) - Number(b[0])).slice(-7);
    const valid = last7.length === 7 && last7.every((c, index) => Number.isFinite(Number(c[0])) && Number.isFinite(Number(c[4])) && Number(c[4]) > 0 &&
      (index === 0 || Number(c[0]) - Number(last7[index - 1][0]) === 3600));
    if (valid) priceDrift6hPct = ((Number(last7[6][4]) - Number(last7[0][4])) / Number(last7[0][4])) * 100;
  }
  const priceDriftAvailable = Number.isFinite(priceDrift6hPct);
  if (!priceDriftAvailable) priceDrift6hPct = 0; // Legacy numeric field; availability distinguishes missing data.
  const volume24hAvailable = toFiniteNumber(attrs.volume_usd?.h24, NaN) >= 0;
  const priceAvailable = Number.isFinite(toFiniteNumber(attrs.base_token_price_usd, NaN)) && toFiniteNumber(attrs.base_token_price_usd, 0) > 0;

  const reserveInUsd = toFiniteNumber(attrs.reserve_in_usd, 0);
  const volume24hUsd = toFiniteNumber(attrs.volume_usd?.h24, 0);
  const volumeToReserveRatio24h = reserveInUsd > 0 ? volume24hUsd / reserveInUsd : 0;
  const fdvUsd = attrs.fdv_usd !== null && attrs.fdv_usd !== undefined
    ? toFiniteNumber(attrs.fdv_usd, 0)
    : null;
  const priceUsd = toFiniteNumber(attrs.base_token_price_usd, 0);

  // 4 Criteria Checks
  const buyPressurePassed =
    flow1hAvailable && flow6hAvailable && h1Buys >= 3 &&
    h6Buyers >= 5 &&
    h1Buys > h1Sells * MIN_BUY_SELL_RATIO_1H &&
    h6Buyers > h6Sellers * MIN_BUYER_SELLER_RATIO_6H;

  const volumeAccelerationPassed =
    volStats.complete &&
    volStats.avgHourlyVolPrev9h > 0 &&
    volStats.volumeAccelerationRatio >= MIN_VOLUME_ACCELERATION_RATIO;

  const lowPriceDriftPassed =
    priceDriftAvailable && priceDrift6hPct >= MIN_PRICE_DRIFT_6H_PCT &&
    priceDrift6hPct <= MAX_PRICE_DRIFT_6H_PCT;

  const liquiditySafetyPassed =
    volume24hAvailable && reserveInUsd >= minLiquidityUsd &&
    reserveInUsd <= maxLiquidityUsd &&
    volumeToReserveRatio24h < MAX_WASH_TRADING_VOL_RESERVE_RATIO;

  const criteria: AccumulationCriteriaStatus = {
    buyPressure: buyPressurePassed,
    volumeAcceleration: volumeAccelerationPassed,
    lowPriceDrift: lowPriceDriftPassed,
    liquiditySafety: liquiditySafetyPassed,
  };

  const passedCount = Object.values(criteria).filter(Boolean).length;
  const complete = flow1hAvailable && flow6hAvailable && volStats.complete &&
    priceDriftAvailable && volume24hAvailable && priceAvailable && reserveInUsd > 0;
  const passedAllCriteria = complete && passedCount === 4;
  const stage = !complete ? 'incomplete' : passedAllCriteria ? 'strict' :
    passedCount === 3 ? 'expanded' : 'evaluated';
  const buysPerBuyer1h = flow1hAvailable && h1Buyers > 0 ? h1Buys / h1Buyers : null;

  // Weighted Accumulation Score (0-100)
  // 1) Buyer imbalance index (0..40)
  const h1Score =
    !flow1hAvailable || h1Buys === 0
      ? 0
      : clamp(((buyPressureRatio1h - 0.8) / (2.5 - 0.8)) * 20, 0, 20);
  const h6Score =
    !flow6hAvailable || h6Buyers === 0
      ? 0
      : clamp(((buyerSellerRatio6h - 0.8) / (2.2 - 0.8)) * 20, 0, 20);
  // Discount thin samples and repeated buys by a small set of addresses.
  const breadth = clamp(h1Buyers / 5, 0, 1) * clamp(h1Buyers * 3 / Math.max(h1Buys, 1), 0, 1);
  const buyerImbalanceScore = Math.round(h1Score * breadth + h6Score * clamp(h6Buyers / 10, 0, 1));

  // 2) Volume acceleration index (0..35)
  const volumeAccelerationScore =
    !volStats.complete || volStats.volumeAccelerationRatio <= 0
      ? 0
      : Math.round(
          clamp(
            ((volStats.volumeAccelerationRatio - 0.75) / (3.2 - 0.75)) * 35,
            0,
            35
          )
        );

  // 3) Price stability / low-drift index (0..25)
  let priceStabilityScore = 0;
  if (!priceDriftAvailable) {
    priceStabilityScore = 0;
  } else if (priceDrift6hPct >= 0 && priceDrift6hPct <= 12) {
    priceStabilityScore = 25;
  } else if (priceDrift6hPct > 12 && priceDrift6hPct <= 25) {
    priceStabilityScore = Math.round(25 - ((priceDrift6hPct - 12) / 13) * 10);
  } else if (priceDrift6hPct >= -5 && priceDrift6hPct < 0) {
    priceStabilityScore = Math.round(22 - (Math.abs(priceDrift6hPct) / 5) * 5);
  } else if (priceDrift6hPct > 25 && priceDrift6hPct <= 60) {
    priceStabilityScore = Math.round(clamp(12 - ((priceDrift6hPct - 25) / 35) * 12, 0, 12));
  } else {
    priceStabilityScore = 2;
  }

  const accumulationScore = clamp(
    buyerImbalanceScore + volumeAccelerationScore + priceStabilityScore,
    0,
    100
  );

  let tier: AccumulationTier = 'Filtered';
  if (accumulationScore >= 80 && passedAllCriteria) {
    tier = 'Strong Accumulation';
  } else if (accumulationScore >= 60 && (passedAllCriteria || criteria.buyPressure)) {
    tier = 'Steady Accumulation';
  } else if (accumulationScore >= 40) {
    tier = 'Early Watch';
  }

  const baseTokenId = pool.relationships?.base_token?.data?.id || '';
  const fallbackTokenAddress = baseTokenId.startsWith('solana_')
    ? baseTokenId.slice('solana_'.length)
    : baseTokenId;
  const tokenAddress = baseToken?.attributes?.address || fallbackTokenAddress;

  const poolPairName = attrs.name || 'UNKNOWN / SOL';
  const fallbackSymbol = poolPairName.split('/')[0]?.trim() || 'TOKEN';
  const tokenName = baseToken?.attributes?.name || fallbackSymbol;
  const tokenSymbol = baseToken?.attributes?.symbol || fallbackSymbol;

  const dexId = pool.relationships?.dex?.data?.id || 'solana-dex';
  const dexName = dex?.attributes?.name || formatDexName(dexId);

  return {
    poolAddress: attrs.address,
    poolName: poolPairName,
    tokenAddress,
    tokenName,
    tokenSymbol,
    tokenImage: baseToken?.attributes?.image_url || null,
    coingeckoCoinId: baseToken?.attributes?.coingecko_coin_id || null,
    dexId,
    dexName,
    poolCreatedAt: attrs.pool_created_at || null,
    source,
    accumulationScore,
    tier,
    passedAllCriteria,
    stage, passedCount, buysPerBuyer1h,
    criteria,
    scoreBreakdown: {
      buyerImbalanceScore,
      volumeAccelerationScore,
      priceStabilityScore,
    },
    metrics: {
      buyPressureRatio1h,
      buyerSellerRatio6h,
      h1Buys,
      h1Sells,
      h1Buyers,
      h1Sellers,
      h6Buys,
      h6Sells,
      h6Buyers,
      h6Sellers,
      avgHourlyVolLast3h: volStats.avgHourlyVolLast3h,
      avgHourlyVolPrev9h: volStats.avgHourlyVolPrev9h,
      volumeAccelerationRatio: volStats.volumeAccelerationRatio,
      volumeSurgePct: volStats.volumeSurgePct,
      priceDrift6hPct,
      reserveInUsd,
      volume24hUsd,
      volumeToReserveRatio24h,
      fdvUsd,
      priceUsd,
      candleCount: volStats.candleCount,
      availability: { flow1h: flow1hAvailable, flow6h: flow6hAvailable, volumeAcceleration: volStats.complete,
        priceDrift6h: priceDriftAvailable, volume24h: volume24hAvailable, price: priceAvailable },
    },
    geckoTerminalUrl: `https://www.geckoterminal.com/solana/pools/${attrs.address}`,
    jupiterSwapUrl: `https://jup.ag/swap?sell=So11111111111111111111111111111111111111112&buy=${tokenAddress}`,
  };
}

export function formatDexName(dexId: string): string {
  const normalized = dexId.toLowerCase();
  if (normalized.includes('raydium')) return 'Raydium';
  if (normalized.includes('orca')) return 'Orca';
  if (normalized.includes('meteora')) return 'Meteora';
  if (normalized.includes('pumpswap')) return 'PumpSwap';
  if (normalized.includes('pump')) return 'Pump.fun';
  if (normalized.includes('jupiter')) return 'Jupiter';
  return dexId
    .split(/[-_]/g)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let index = 0;

  async function runNext() {
    while (index < items.length) {
      const current = index++;
      results[current] = await worker(items[current]);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () =>
    runNext()
  );
  await Promise.all(workers);
  return results;
}

const RADAR_STALE_TTL_MS = 25 * 60 * 1000;

const globalForRadar = globalThis as unknown as {
  __radarStaleCache?: Map<string, { value: AccumulationRadarResponse; staleExpiresAt: number }>;
  __radarInFlight?: Map<string, Promise<AccumulationRadarResponse>>;
  __radarBackgroundRefreshes?: Set<string>;
};

const radarStaleCache =
  globalForRadar.__radarStaleCache ?? new Map<string, { value: AccumulationRadarResponse; staleExpiresAt: number }>();
const radarInFlight =
  globalForRadar.__radarInFlight ?? new Map<string, Promise<AccumulationRadarResponse>>();
const radarBackgroundRefreshes =
  globalForRadar.__radarBackgroundRefreshes ?? new Set<string>();
globalForRadar.__radarStaleCache = radarStaleCache;
globalForRadar.__radarInFlight = radarInFlight;
globalForRadar.__radarBackgroundRefreshes = radarBackgroundRefreshes;

async function computeAccumulationRadarData(options: {
  minLiquidityUsd: number;
  maxLiquidityUsd: number;
  bypassCache: boolean;
  cacheKey: string;
}): Promise<AccumulationRadarResponse> {
  const { minLiquidityUsd, maxLiquidityUsd, bypassCache, cacheKey } = options;
  const cfg = resolveCoinGeckoConfig();

  const [newPoolsRes, trendingPoolsRes] = await Promise.all([
    fetchSolanaNewPools(1, bypassCache),
    fetchSolanaTrendingPools(1, bypassCache),
  ]);

  if (!Array.isArray(newPoolsRes.data) || !Array.isArray(trendingPoolsRes.data)) {
    throw new Error('Invalid discovery pool response');
  }
  let observedAt = Math.min(newPoolsRes.fetchedAt, trendingPoolsRes.fetchedAt);
  const tokensById = new Map<string, CgTokenResource>();
  const dexesById = new Map<string, CgDexResource>();

  for (const res of [newPoolsRes, trendingPoolsRes]) {
    const maps = buildIncludedMaps(res.included);
    maps.tokensById.forEach((v, k) => tokensById.set(k, v));
    maps.dexesById.forEach((v, k) => dexesById.set(k, v));
  }

  const poolMap = new Map<
    string,
    { pool: CgPoolResource; source: 'new_pools' | 'trending_pools' | 'both' }
  >();

  for (const pool of newPoolsRes.data || []) {
    const addr = pool.attributes?.address;
    if (!addr) continue;
    poolMap.set(addr, { pool, source: 'new_pools' });
  }

  for (const pool of trendingPoolsRes.data || []) {
    const addr = pool.attributes?.address;
    if (!addr) continue;
    const existing = poolMap.get(addr);
    if (existing) {
      existing.source = 'both';
    } else {
      poolMap.set(addr, { pool, source: 'trending_pools' });
    }
  }

  const allUniquePools = Array.from(poolMap.values());

  // Filter to liquidity corridor ($15k - $500k) and exclude major quote-only pairs
  const corridorCandidates = allUniquePools.filter(({ pool }) => {
    const reserve = toFiniteNumber(pool.attributes?.reserve_in_usd, 0);
    if (reserve < minLiquidityUsd || reserve > maxLiquidityUsd) return false;

    const baseTokenId = pool.relationships?.base_token?.data?.id || '';
    const baseAddress = baseTokenId.startsWith('solana_')
      ? baseTokenId.slice('solana_'.length)
      : baseTokenId;
    if (MAJOR_SOLANA_MINTS.has(baseAddress)) return false;

    const vol24 = toFiniteNumber(pool.attributes?.volume_usd?.h24, 0);
    if (reserve > 0 && vol24 / reserve >= MAX_WASH_TRADING_VOL_RESERVE_RATIO * 2) {
      return false;
    }

    return true;
  });

  // Prioritize candidates likely to show accumulation to make optimal use of API rate limits
  const prioritizedCandidates = [...corridorCandidates]
    .sort((a, b) => {
      const aH1 = a.pool.attributes.transactions?.h1;
      const bH1 = b.pool.attributes.transactions?.h1;
      const aRatio = aH1 ? (aH1.buys || 0) / Math.max(aH1.sells || 1, 1) : 0;
      const bRatio = bH1 ? (bH1.buys || 0) / Math.max(bH1.sells || 1, 1) : 0;
      const aDrift = toFiniteNumber(a.pool.attributes.price_change_percentage?.h6, 999);
      const bDrift = toFiniteNumber(b.pool.attributes.price_change_percentage?.h6, 999);
      const aInDrift = aDrift >= MIN_PRICE_DRIFT_6H_PCT && aDrift <= MAX_PRICE_DRIFT_6H_PCT ? 1 : 0;
      const bInDrift = bDrift >= MIN_PRICE_DRIFT_6H_PCT && bDrift <= MAX_PRICE_DRIFT_6H_PCT ? 1 : 0;
      if (bInDrift !== aInDrift) return bInDrift - aInDrift;
      return bRatio - aRatio;
    })
    .slice(0, 10);

  const concurrency = cfg.dataSource === 'geckoterminal-public' ? 4 : 6;
  const evaluated = await mapWithConcurrency(
    prioritizedCandidates,
    concurrency,
    async ({ pool, source }): Promise<AccumulationSignalItem | null> => {
      const poolAddr = pool.attributes.address;
      try {
        const initialBaseTokenId = pool.relationships?.base_token?.data?.id || '';
        const needsDetails =
          !pool.attributes?.transactions?.h1 ||
          !pool.attributes?.transactions?.h6 ||
          !tokensById.has(initialBaseTokenId);

        const [detailRes, ohlcvRes] = await Promise.all([
          needsDetails ? fetchSolanaPoolDetails(poolAddr, bypassCache).catch(() => null) : Promise.resolve(null),
          fetchSolanaPoolOhlcvHour(poolAddr, 12, 1, bypassCache).catch(() => null),
        ]);

        if (detailRes) observedAt = Math.min(observedAt, detailRes.fetchedAt);
        if (ohlcvRes) observedAt = Math.min(observedAt, ohlcvRes.fetchedAt);
        let mergedPool = pool;
        if (detailRes?.data) {
          mergedPool = detailRes.data;
          const detailMaps = buildIncludedMaps(detailRes.included);
          detailMaps.tokensById.forEach((v, k) => tokensById.set(k, v));
          detailMaps.dexesById.forEach((v, k) => dexesById.set(k, v));
        }

        const candles = ohlcvRes?.data?.attributes?.ohlcv_list || [];
        const baseTokenId = mergedPool.relationships?.base_token?.data?.id || '';
        const dexId = mergedPool.relationships?.dex?.data?.id || '';

        return scorePoolAccumulation({
          pool: mergedPool,
          candles,
          baseToken: tokensById.get(baseTokenId),
          dex: dexesById.get(dexId),
          source,
          minLiquidityUsd,
          maxLiquidityUsd,
        });
      } catch (err) {
        console.warn(`Failed evaluating pool ${poolAddr}:`, safeErrorDetails(err));
        return null;
      }
    }
  );

  const candidates = evaluated
    .filter((item): item is AccumulationSignalItem => item !== null)
    .sort((a, b) => {
      if (a.passedAllCriteria !== b.passedAllCriteria) {
        return a.passedAllCriteria ? -1 : 1;
      }
      if (a.stage !== b.stage && (a.stage === 'expanded' || b.stage === 'expanded')) {
        return a.stage === 'expanded' ? -1 : 1;
      }
      return b.accumulationScore - a.accumulationScore;
    });

  const signals = candidates.filter((item) => item.passedAllCriteria);

  const generatedAt = Date.now();
  const payload: AccumulationRadarResponse = {
    signals,
    candidates,
    meta: {
      observedAt,
      history: 'unavailable',
      scannedPools: allUniquePools.length,
      corridorPools: corridorCandidates.length,
      evaluatedPools: candidates.length,
      passedCount: signals.length,
      minLiquidityUsd,
      maxLiquidityUsd,
      cached: false,
      cacheExpiresAt: generatedAt + RADAR_CACHE_TTL_MS,
      generatedAt,
      dataSource: cfg.dataSource,
    },
  };

  if (minLiquidityUsd !== DEFAULT_MIN_LIQUIDITY_USD || maxLiquidityUsd !== DEFAULT_MAX_LIQUIDITY_USD) {
    payload.meta.history = 'custom';
  } else if (generatedAt - observedAt >= RADAR_CACHE_TTL_MS) {
    payload.meta.history = 'stale';
  } else if (process.env.DATABASE_URL) {
    try {
      payload.meta.history = await recordRadarSignals(payload);
    } catch (error) {
      console.warn('Signal history unavailable', safeErrorDetails(error));
    }
  }
  const expiresAt = setCachedValue(cacheKey, payload, Math.max(0, observedAt + RADAR_CACHE_TTL_MS - Date.now()));
  payload.meta.cacheExpiresAt = expiresAt;
  if (radarStaleCache.size >= 100) radarStaleCache.delete(radarStaleCache.keys().next().value!);
  radarStaleCache.set(cacheKey, {
    value: payload,
    staleExpiresAt: generatedAt + RADAR_STALE_TTL_MS,
  });
  return payload;
}

export async function getAccumulationRadarData(options?: {
  minLiquidityUsd?: number;
  maxLiquidityUsd?: number;
  bypassCache?: boolean;
}): Promise<AccumulationRadarResponse> {
  const minLiquidityUsd = options?.minLiquidityUsd ?? DEFAULT_MIN_LIQUIDITY_USD;
  const maxLiquidityUsd = options?.maxLiquidityUsd ?? DEFAULT_MAX_LIQUIDITY_USD;
  const bypassCache = Boolean(options?.bypassCache);

  const cfg = resolveCoinGeckoConfig();
  const cacheKey = `radar:solana:${cfg.dataSource}:${minLiquidityUsd}:${maxLiquidityUsd}`;

  if (!bypassCache) {
    const cached = getCachedValue<AccumulationRadarResponse>(cacheKey);
    if (cached) {
      return {
        ...cached.value,
        meta: {
          ...cached.value.meta,
          cached: true,
          cacheExpiresAt: cached.expiresAt,
        },
      };
    }

    const stale = radarStaleCache.get(cacheKey);
    if (stale && Date.now() <= stale.staleExpiresAt) {
      if (!radarBackgroundRefreshes.has(cacheKey) && !radarInFlight.has(cacheKey)) {
        radarBackgroundRefreshes.add(cacheKey);
        void computeAccumulationRadarData({
          minLiquidityUsd,
          maxLiquidityUsd,
          bypassCache: true,
          cacheKey,
        })
          .catch(() => {})
          .finally(() => {
            radarBackgroundRefreshes.delete(cacheKey);
          });
      }
      return {
        ...stale.value,
        meta: {
          ...stale.value.meta,
          cached: true,
        },
      };
    }
  }

  const pending = radarInFlight.get(cacheKey);
  if (pending) return pending;

  const request = computeAccumulationRadarData({
    minLiquidityUsd,
    maxLiquidityUsd,
    bypassCache,
    cacheKey,
  });
  radarInFlight.set(cacheKey, request);
  try {
    return await request;
  } finally {
    if (radarInFlight.get(cacheKey) === request) radarInFlight.delete(cacheKey);
  }
}
