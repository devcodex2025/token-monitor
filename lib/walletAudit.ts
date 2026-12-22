import { safeErrorDetails } from '@/lib/safeError';
import { Connection, LAMPORTS_PER_SOL, PublicKey } from '@solana/web3.js';
import {
  buildIncludedMaps,
  fetchSimpleTokenPricesSolana,
  fetchSimpleTokenPricesSolanaWithMeta,
  fetchSolanaTokenPools,
  fetchSolanaTokenPoolsWithMeta,
  fetchSolanaTokensMulti,
  getCachedValue,
  setCachedValue,
  resolveCoinGeckoConfig,
  WALLET_CACHE_TTL_MS,
} from '@/lib/coingecko';
import { formatDexName } from '@/lib/accumulationRadar';
import {
  CgPoolResource,
  CgTokenResource,
  SlippageRiskLevel,
  WalletAuditResponse,
  WalletSnapshotMap,
  WalletTokenAuditItem,
  WalletTokenHolding,
  WalletTokenPoolInfo,
} from '@/types/coingecko';

export const SPL_TOKEN_PROGRAM_ID = new PublicKey(
  'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
);
export const TOKEN_2022_PROGRAM_ID = new PublicKey(
  'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
);

export class TokenMintAddressError extends Error {
  public readonly isTokenMint = true;
  public readonly tokenAddress: string;

  constructor(tokenAddress: string) {
    super(
      'This address is a Solana token mint, not a wallet address. Use Token Audit instead.'
    );
    this.name = 'TokenMintAddressError';
    this.tokenAddress = tokenAddress;
  }
}

// Public active Solana wallet for 1-click Demo Mode (holds multiple real SPL tokens)
export const DEMO_SOLANA_WALLET_ADDRESS =
  'vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg';

const HOURS_24_MS = 24 * 60 * 60 * 1000;
const HOURS_72_MS = 72 * 60 * 60 * 1000;

function toFiniteNumber(value: string | number | null | undefined, fallback = 0): number {
  if (value === null || value === undefined || value === '') return fallback;
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

export function resolveSolanaRpcEndpoints(heliusApiKey?: string): string[] {
  const endpoints: string[] = [];
  if (process.env.SOLANA_RPC_URL?.trim()) {
    endpoints.push(process.env.SOLANA_RPC_URL.trim());
  }
  const effectiveHeliusKey = heliusApiKey?.trim() || process.env.HELIUS_API_KEY?.trim();
  if (effectiveHeliusKey) {
    endpoints.push(`https://mainnet.helius-rpc.com/?api-key=${effectiveHeliusKey}`);
  }
  endpoints.push('https://api.mainnet-beta.solana.com');
  return Array.from(new Set(endpoints));
}

export async function scanSolanaWalletTokenHoldings(
  walletAddress: string,
  heliusApiKey?: string,
  bypassCache = false,
): Promise<WalletTokenHolding[]> {
  const { holdings } = await scanSolanaWalletBalances(walletAddress, heliusApiKey, bypassCache);
  // The liquidity audit skips likely one-of-one NFTs. The balance scan retains them.
  return holdings.filter(({ decimals, rawAmount }) => decimals !== 0 || rawAmount !== '1');
}

export async function scanSolanaWalletBalances(
  walletAddress: string,
  heliusApiKey?: string,
  bypassCache = false,
): Promise<{ holdings: WalletTokenHolding[]; nativeSol: number; fetchedAt: number }> {
  type Snapshot = { holdings: WalletTokenHolding[]; nativeSol: number; fetchedAt: number };
  const cacheKey = `solana:wallet_balances:${walletAddress}`;
  if (!bypassCache) {
    const cached = getCachedValue<Snapshot>(cacheKey);
    if (cached) return cached.value;
  }

  const owner = new PublicKey(walletAddress);
  const endpoints = resolveSolanaRpcEndpoints(heliusApiKey);

  let lastError: unknown = null;

  for (const rpcUrl of endpoints) {
    try {
      const connection = new Connection(rpcUrl, 'confirmed');
      const [accountInfo, splAccounts, token2022Accounts] = await Promise.all([
        connection.getParsedAccountInfo(owner),
        connection.getParsedTokenAccountsByOwner(owner, {
          programId: SPL_TOKEN_PROGRAM_ID,
        }),
        connection.getParsedTokenAccountsByOwner(owner, {
          programId: TOKEN_2022_PROGRAM_ID,
        }),
      ]);

      const accountOwner = accountInfo?.value?.owner?.toBase58();
      const parsedType = (
        accountInfo?.value?.data as { parsed?: { type?: string } } | undefined
      )?.parsed?.type;
      if (
        parsedType === 'mint' &&
        (accountOwner === SPL_TOKEN_PROGRAM_ID.toBase58() ||
          accountOwner === TOKEN_2022_PROGRAM_ID.toBase58())
      ) {
        throw new TokenMintAddressError(walletAddress);
      }

      const aggregated = new Map<string, WalletTokenHolding>();

      const processAccounts = (
        accounts: typeof splAccounts.value,
        program: 'spl-token' | 'token-2022'
      ) => {
        for (const item of accounts) {
          const parsed = item.account.data.parsed as {
            info?: {
              mint?: string;
              tokenAmount?: {
                amount?: string;
                decimals?: number;
                uiAmount?: number | null;
                uiAmountString?: string;
              };
            };
          };

          const mint = parsed?.info?.mint;
          const tokenAmount = parsed?.info?.tokenAmount;
          if (!mint || !tokenAmount) continue;

          const decimals = Number(tokenAmount.decimals ?? 0);
          const rawAmount = String(tokenAmount.amount ?? '0');
          const uiAmount =
            typeof tokenAmount.uiAmount === 'number'
              ? tokenAmount.uiAmount
              : Number(tokenAmount.uiAmountString || 0);

          if (!Number.isFinite(uiAmount) || uiAmount <= 0) continue;

          const existing = aggregated.get(mint);
          if (existing) {
            existing.uiAmount += uiAmount;
            try {
              existing.rawAmount = (
                BigInt(existing.rawAmount) + BigInt(rawAmount)
              ).toString();
            } catch {
              // Ignore BigInt overflow/format edge case
            }
          } else {
            aggregated.set(mint, {
              mint,
              rawAmount,
              decimals,
              uiAmount,
              program,
            });
          }
        }
      };

      processAccounts(splAccounts.value, 'spl-token');
      processAccounts(token2022Accounts.value, 'token-2022');

      const snapshot: Snapshot = {
        holdings: Array.from(aggregated.values()),
        nativeSol: (accountInfo.value?.lamports ?? 0) / LAMPORTS_PER_SOL,
        fetchedAt: Date.now(),
      };
      setCachedValue(cacheKey, snapshot, 60 * 1000);
      return snapshot;
    } catch (err) {
      if (err instanceof TokenMintAddressError) {
        throw err;
      }
      lastError = err;
      console.warn('Solana RPC scan failed; trying another configured endpoint.');
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Failed to scan Solana wallet token accounts');
}

export function evaluateTokenAudit(params: {
  holding: WalletTokenHolding;
  cgToken?: CgTokenResource;
  poolsRaw: CgPoolResource[];
  dexesById: Map<string, { attributes?: { name?: string } }>;
  simplePriceUsd: number | null;
  previousSnapshot?: WalletSnapshotMap[string];
  nowMs?: number;
}): WalletTokenAuditItem {
  const {
    holding,
    cgToken,
    poolsRaw,
    dexesById,
    simplePriceUsd,
    previousSnapshot,
    nowMs = Date.now(),
  } = params;

  const attrs = cgToken?.attributes;
  const validMetric = (value: unknown) => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) && Number(value) >= 0;
  const priceAvailable = (validMetric(attrs?.price_usd) && Number(attrs?.price_usd) > 0) || (typeof simplePriceUsd === 'number' && Number.isFinite(simplePriceUsd) && simplePriceUsd > 0);
  const priceUsd =
    toFiniteNumber(attrs?.price_usd, 0) ||
    (simplePriceUsd && simplePriceUsd > 0 ? simplePriceUsd : 0);
  const positionUsd = holding.uiAmount * priceUsd;
  const totalReserveInUsd = toFiniteNumber(attrs?.total_reserve_in_usd, 0);
  const fdvUsd =
    attrs?.fdv_usd !== null && attrs?.fdv_usd !== undefined
      ? toFiniteNumber(attrs.fdv_usd, 0)
      : null;
  const marketCapUsd =
    attrs?.market_cap_usd !== null && attrs?.market_cap_usd !== undefined
      ? toFiniteNumber(attrs.market_cap_usd, 0)
      : null;
  const volume24hFromToken = toFiniteNumber(attrs?.volume_usd?.h24, 0);
  const coingeckoCoinId = attrs?.coingecko_coin_id || null;
  const coingeckoListed = Boolean(coingeckoCoinId) || Boolean(simplePriceUsd && simplePriceUsd > 0);

  const prevPoolsMap = new Map(
    (previousSnapshot?.pools || []).map((p) => [p.poolAddress, p])
  );

  // Deduplicate and format pool list
  const seenPoolAddrs = new Set<string>();
  const pools: WalletTokenPoolInfo[] = [];

  for (const pool of poolsRaw) {
    const pAttrs = pool.attributes;
    if (!pAttrs?.address || seenPoolAddrs.has(pAttrs.address)) continue;
    seenPoolAddrs.add(pAttrs.address);

    const dexId = pool.relationships?.dex?.data?.id || 'solana-dex';
    const dexName = dexesById.get(dexId)?.attributes?.name || formatDexName(dexId);
    const reserveInUsd = toFiniteNumber(pAttrs.reserve_in_usd, 0);
    const volume24hUsd = toFiniteNumber(pAttrs.volume_usd?.h24, 0);
    const baseMint = pool.relationships?.base_token?.data?.id?.replace(/^solana_/, '');
    const quoteMint = pool.relationships?.quote_token?.data?.id?.replace(/^solana_/, '');
    const isBase = baseMint === holding.mint;
    const isQuote = quoteMint === holding.mint;
    const priceField = isBase ? pAttrs.base_token_price_usd : isQuote ? pAttrs.quote_token_price_usd : null;
    const priceUsd = toFiniteNumber(priceField, 0);
    const priceChange24hPct = isBase ? toFiniteNumber(pAttrs.price_change_percentage?.h24, 0) : 0;
    const h24Tx = pAttrs.transactions?.h24;
    const flowAvailable = (isBase || isQuote) && Boolean(h24Tx && ['buys', 'sells', 'buyers', 'sellers'].every((key) => validMetric(h24Tx[key as keyof typeof h24Tx])));

    const createdMs = pAttrs.pool_created_at ? Date.parse(pAttrs.pool_created_at) : NaN;
    const ageMs = Number.isFinite(createdMs) ? nowMs - createdMs : Infinity;
    const isNew24h = ageMs >= 0 && ageMs <= HOURS_24_MS;
    const isNew72h = ageMs >= 0 && ageMs <= HOURS_72_MS;

    const prevPool = prevPoolsMap.get(pAttrs.address);
    const isNewlyDetectedSinceLastScan = Boolean(previousSnapshot && !prevPool);
    const reserveChangePctSinceLastScan =
      prevPool && prevPool.reserveInUsd > 0
        ? ((reserveInUsd - prevPool.reserveInUsd) / prevPool.reserveInUsd) * 100
        : null;

    pools.push({
      poolAddress: pAttrs.address,
      poolName: pAttrs.name || `${attrs?.symbol || 'TOKEN'} / SOL`,
      dexId,
      dexName,
      poolCreatedAt: pAttrs.pool_created_at || null,
      reserveInUsd,
      volume24hUsd,
      priceUsd,
      priceChange24hPct,
      buys24h: flowAvailable ? Math.max(0, Number(isQuote ? h24Tx?.sells : h24Tx?.buys) || 0) : 0,
      sells24h: flowAvailable ? Math.max(0, Number(isQuote ? h24Tx?.buys : h24Tx?.sells) || 0) : 0,
      buyers24h: flowAvailable ? Math.max(0, Number(isQuote ? h24Tx?.sellers : h24Tx?.buyers) || 0) : 0,
      sellers24h: flowAvailable ? Math.max(0, Number(isQuote ? h24Tx?.buyers : h24Tx?.sellers) || 0) : 0,
      isNew24h,
      isNew72h,
      isNewlyDetectedSinceLastScan,
      reserveChangePctSinceLastScan,
      geckoTerminalUrl: `https://www.geckoterminal.com/solana/pools/${pAttrs.address}`,
      availability: { reserve: validMetric(pAttrs.reserve_in_usd), volume24h: validMetric(pAttrs.volume_usd?.h24),
        price: validMetric(priceField) && Number(priceField) > 0, priceChange24h: isBase && pAttrs.price_change_percentage?.h24 != null && Number.isFinite(Number(pAttrs.price_change_percentage.h24)), flow24h: flowAvailable },
    });
  }

  pools.sort((a, b) => b.reserveInUsd - a.reserveInUsd);

  const primaryPool = pools[0] || null;
  const effectiveReserveUsd =
    totalReserveInUsd > 0
      ? totalReserveInUsd
      : pools.reduce((sum, p) => sum + p.reserveInUsd, 0);

  const primaryReserveUsd = primaryPool?.reserveInUsd || effectiveReserveUsd;
  const depthDenominator = primaryReserveUsd > 0 ? primaryReserveUsd : effectiveReserveUsd;

  const positionShareOfPoolPct =
    depthDenominator > 0 && positionUsd > 0
      ? (positionUsd / depthDenominator) * 100
      : null;

  let slippageRisk: SlippageRiskLevel = 'UNKNOWN';
  let slippageWarning: string | null = null;

  if (!priceAvailable) {
    slippageRisk = 'UNKNOWN';
    slippageWarning = 'Token price unavailable; position value and slippage risk cannot be assessed';
  } else if (depthDenominator <= 0) {
    slippageRisk = 'UNKNOWN';
    slippageWarning = cgToken
      ? 'No active DEX pool liquidity found'
      : 'Token not indexed on active Solana DEX pools';
  } else if (
    (positionShareOfPoolPct !== null && positionShareOfPoolPct >= 2) ||
    (positionUsd >= 50 && depthDenominator < 5000)
  ) {
    slippageRisk = 'HIGH';
    slippageWarning =
      positionShareOfPoolPct !== null && positionShareOfPoolPct >= 2
        ? `High Slippage Risk: position is ${positionShareOfPoolPct.toFixed(2)}% of primary pool reserve`
        : 'High Slippage Risk: shallow pool liquidity (< $5,000)';
  } else if (positionShareOfPoolPct !== null && positionShareOfPoolPct >= 0.5) {
    slippageRisk = 'MODERATE';
    slippageWarning = `Moderate Slippage Risk: position is ${positionShareOfPoolPct.toFixed(2)}% of pool depth`;
  } else {
    slippageRisk = 'LOW';
  }

  // 24h Net Flow across pools
  const netBuys = pools.reduce((s, p) => s + p.buys24h, 0);
  const netSells = pools.reduce((s, p) => s + p.sells24h, 0);
  const netBuyers = pools.reduce((s, p) => s + p.buyers24h, 0);
  const netSellers = pools.reduce((s, p) => s + p.sellers24h, 0);
  const totalTrades = netBuys + netSells;
  const buyRatioPct = totalTrades > 0 ? (netBuys / totalTrades) * 100 : 50;

  const flow24hAvailable = pools.length > 0 && pools.every((pool) => pool.availability.flow24h);
  const reserveAvailable = validMetric(attrs?.total_reserve_in_usd) || (pools.length > 0 && pools.every((pool) => pool.availability.reserve));
  const volume24hAvailable = validMetric(attrs?.volume_usd?.h24) || (pools.length > 0 && pools.every((pool) => pool.availability.volume24h));
  let sentiment: WalletTokenAuditItem['netFlow24h']['sentiment'] = 'Balanced';
  if (!flow24hAvailable) {
    sentiment = 'Unavailable';
  } else if (totalTrades === 0) {
    sentiment = 'No Activity';
  } else if (buyRatioPct >= 56) {
    sentiment = 'Accumulating';
  } else if (buyRatioPct <= 44) {
    sentiment = 'Distributing';
  }

  // Pool Migration & New Pool Alerts
  const newPoolCount72h = pools.filter((p) => p.isNew72h).length;
  const newlyDetectedPoolsCount = pools.filter(
    (p) => p.isNewlyDetectedSinceLastScan
  ).length;
  const hasNewPoolAlert = newPoolCount72h > 0 || newlyDetectedPoolsCount > 0;

  const migrationReasons: string[] = [];
  const launchpadGraduated = Boolean(attrs?.launchpad_details?.completed);
  const migratedDestinationPool =
    attrs?.launchpad_details?.migrated_destination_pool_address || null;

  if (
    previousSnapshot?.primaryPoolAddress &&
    primaryPool &&
    previousSnapshot.primaryPoolAddress !== primaryPool.poolAddress
  ) {
    migrationReasons.push(
      `Primary liquidity shifted to ${primaryPool.dexName} (${primaryPool.poolAddress.slice(0, 6)}...)`
    );
  }

  const jumpedPool = pools.find(
    (p) => p.reserveChangePctSinceLastScan !== null && p.reserveChangePctSinceLastScan > 30
  );
  if (jumpedPool && jumpedPool.reserveChangePctSinceLastScan !== null) {
    migrationReasons.push(
      `${jumpedPool.dexName} pool reserve jumped +${jumpedPool.reserveChangePctSinceLastScan.toFixed(1)}%`
    );
  }

  if (launchpadGraduated && migratedDestinationPool) {
    migrationReasons.push('Graduated from launchpad curve to AMM pool');
  }

  if (
    pools.length >= 2 &&
    pools.some((p) => p.isNew72h && p.reserveInUsd >= 10_000)
  ) {
    const newMajor = pools.find((p) => p.isNew72h && p.reserveInUsd >= 10_000)!;
    migrationReasons.push(
      `New ${newMajor.dexName} pool (<72h) captured $${Math.round(newMajor.reserveInUsd).toLocaleString()} liquidity`
    );
  }

  const hasLiquidityMigration = migrationReasons.length > 0;
  const dexes = Array.from(new Set(pools.map((p) => p.dexName)));

  const volume24hUsd =
    validMetric(attrs?.volume_usd?.h24)
      ? volume24hFromToken
      : pools.reduce((s, p) => s + p.volume24hUsd, 0);

  const riskScoreBreakdown = {
    liquidity:
      slippageRisk === 'HIGH'
        ? 45
        : slippageRisk === 'MODERATE'
          ? 25
          : slippageRisk === 'UNKNOWN'
            ? 15
            : 0,
    migration: hasLiquidityMigration ? 25 : 0,
    newPool: hasNewPoolAlert ? 15 : 0,
    distribution: sentiment === 'Distributing' ? 10 : 0,
    positionSize: positionUsd >= 100 ? 5 : 0,
  };
  const riskScore = Object.values(riskScoreBreakdown).reduce(
    (total, factor) => total + factor,
    0
  );

  return {
    mint: holding.mint,
    name: attrs?.name || `Token ${holding.mint.slice(0, 4)}...${holding.mint.slice(-4)}`,
    symbol: attrs?.symbol || holding.mint.slice(0, 5),
    imageUrl: attrs?.image_url || null,
    decimals: holding.decimals,
    uiAmount: holding.uiAmount,
    priceUsd,
    positionUsd,
    fdvUsd,
    marketCapUsd,
    coingeckoCoinId,
    coingeckoListed,
    simplePriceUsd,
    totalReserveInUsd: effectiveReserveUsd,
    volume24hUsd,
    positionShareOfPoolPct,
    slippageRisk,
    slippageWarning,
    netFlow24h: {
      buys: netBuys,
      sells: netSells,
      buyers: netBuyers,
      sellers: netSellers,
      buyRatioPct,
      sentiment,
    },
    migration: {
      hasNewPoolAlert,
      newPoolCount72h,
      newlyDetectedPoolsCount,
      hasLiquidityMigration,
      migrationReasons,
      launchpadGraduated,
      migratedDestinationPool,
      dexes,
    },
    pools,
    primaryPoolUrl: primaryPool?.geckoTerminalUrl || null,
    jupiterSwapUrl: `https://jup.ag/swap?sell=${holding.mint}&buy=So11111111111111111111111111111111111111112`,
    availability: { indexed: Boolean(cgToken), price: priceAvailable, positionValue: priceAvailable, reserve: reserveAvailable, volume24h: volume24hAvailable, flow24h: flow24hAvailable },
    riskScore,
    riskScoreBreakdown,
  };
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

export function paginateWalletHoldings(holdings: WalletTokenHolding[], offset: number) {
  if (!Number.isSafeInteger(offset) || offset < 0) throw new Error('Invalid holdings offset');
  const items = holdings.slice(offset, offset + 60);
  return { items, nextOffset: offset + items.length < holdings.length ? offset + items.length : null };
}

export async function runWalletAudit(params: {
  walletAddress: string;
  isDemo?: boolean;
  previousSnapshot?: WalletSnapshotMap;
  heliusApiKey?: string;
  bypassCache?: boolean;
  offset?: number;
  includePoolDetails?: boolean;
}): Promise<WalletAuditResponse> {
  const {
    walletAddress,
    isDemo = false,
    previousSnapshot = {},
    heliusApiKey,
    bypassCache = false,
    offset = 0,
    includePoolDetails = true,
  } = params;

  const holdings = await scanSolanaWalletTokenHoldings(
    walletAddress,
    heliusApiKey,
    bypassCache
  );

  // Enrich holdings in bounded pages to protect provider quotas.
  const page = paginateWalletHoldings(holdings, offset);
  const targetHoldings = page.items;
  const mintAddresses = targetHoldings.map((h) => h.mint);

  if (mintAddresses.length === 0) {
    return {
      walletAddress,
      isDemo,
      tokens: [],
      summary: {
        totalSplAccounts: holdings.length,
        enrichedTokens: 0,
        unindexedTokens: 0,
        totalPositionUsd: 0,
        highSlippageCount: 0,
        newPoolAlertCount: 0,
        liquidityMigrationCount: 0,
        coingeckoListedCount: 0,
      },
      snapshotToSave: {},
      meta: {
        cached: false,
        generatedAt: Date.now(),
        dataSource: resolveCoinGeckoConfig().dataSource,
        holdingsOffset: offset, holdingsAudited: 0, nextOffset: null, deepPoolCount: 0, marketFetchedAt: null,
      },
    };
  }

  const [multiResult, simplePrices] = await Promise.all([
    fetchSolanaTokensMulti(mintAddresses, bypassCache),
    fetchSimpleTokenPricesSolana(mintAddresses, bypassCache),
  ]);

  const cgTokensByMint = new Map<string, CgTokenResource>();
  for (const t of multiResult.tokens) {
    if (t.attributes?.address) {
      cgTokensByMint.set(t.attributes.address, t);
    }
  }

  // Select top indexed tokens (up to 10) for deep cross-DEX pool history
  const indexedHoldings = targetHoldings
    .filter((h) => cgTokensByMint.has(h.mint))
    .sort((a, b) => {
      const aPrice = toFiniteNumber(cgTokensByMint.get(a.mint)?.attributes?.price_usd, 0);
      const bPrice = toFiniteNumber(cgTokensByMint.get(b.mint)?.attributes?.price_usd, 0);
      return b.uiAmount * bPrice - a.uiAmount * aPrice;
    })
    .slice(0, includePoolDetails ? 10 : 0);

  const poolsByMint = new Map<string, CgPoolResource[]>();
  const dexesById = new Map<string, { attributes?: { name?: string } }>();

  await mapWithConcurrency(indexedHoldings, 2, async (holding) => {
    try {
      const poolsRes = await fetchSolanaTokenPools(holding.mint, bypassCache);
      poolsByMint.set(holding.mint, poolsRes.data || []);
      const maps = buildIncludedMaps(poolsRes.included);
      maps.dexesById.forEach((v, k) => dexesById.set(k, v));
    } catch (err) {
      console.warn(`Failed fetching pools for token ${holding.mint}:`, safeErrorDetails(err));
    }
  });

  const nowMs = Date.now();
  const auditedTokens: WalletTokenAuditItem[] = targetHoldings.map((holding) => {
    const cgToken = cgTokensByMint.get(holding.mint);
    let poolsRaw = poolsByMint.get(holding.mint) || [];

    // Fallback to included top_pools from /tokens/multi if deep fetch was skipped/failed
    if (poolsRaw.length === 0 && cgToken?.relationships?.top_pools?.data) {
      poolsRaw = cgToken.relationships.top_pools.data
        .map((ref) => multiResult.includedPools.get(ref.id))
        .filter((p): p is CgPoolResource => Boolean(p));
    }

    const simpleEntry =
      simplePrices[holding.mint] || simplePrices[holding.mint.toLowerCase()];
    const simplePriceUsd =
      typeof simpleEntry?.usd === 'number' ? simpleEntry.usd : null;

    return evaluateTokenAudit({
      holding,
      cgToken,
      poolsRaw,
      dexesById,
      simplePriceUsd,
      previousSnapshot: previousSnapshot[holding.mint],
      nowMs,
    });
  });

  // Default sort: highest risk / migration activity first, then USD value
  auditedTokens.sort((a, b) => {
    if (b.riskScore !== a.riskScore) return b.riskScore - a.riskScore;
    return b.positionUsd - a.positionUsd;
  });

  const snapshotToSave: WalletSnapshotMap = {};
  for (const token of auditedTokens) {
    if (token.pools.length > 0 || token.totalReserveInUsd > 0) {
      snapshotToSave[token.mint] = {
        mint: token.mint,
        totalReserveInUsd: token.totalReserveInUsd,
        primaryPoolAddress: token.pools[0]?.poolAddress || null,
        pools: token.pools.slice(0, 10).map((p) => ({
          poolAddress: p.poolAddress,
          reserveInUsd: p.reserveInUsd,
          dexName: p.dexName,
        })),
        updatedAt: nowMs,
      };
    }
  }

  const summary = {
    totalSplAccounts: holdings.length,
    enrichedTokens: auditedTokens.filter((t) => cgTokensByMint.has(t.mint)).length,
    unindexedTokens: auditedTokens.filter((t) => !cgTokensByMint.has(t.mint)).length,
    totalPositionUsd: auditedTokens.reduce((sum, t) => sum + t.positionUsd, 0),
    highSlippageCount: auditedTokens.filter((t) => t.slippageRisk === 'HIGH').length,
    newPoolAlertCount: auditedTokens.filter((t) => t.migration.hasNewPoolAlert).length,
    liquidityMigrationCount: auditedTokens.filter(
      (t) => t.migration.hasLiquidityMigration
    ).length,
    coingeckoListedCount: auditedTokens.filter((t) => t.coingeckoListed).length,
  };

  return {
    walletAddress,
    isDemo,
    tokens: auditedTokens,
    summary,
    snapshotToSave,
    meta: {
      cached: false,
      generatedAt: nowMs,
      dataSource: multiResult.dataSource,
      marketFetchedAt: multiResult.fetchedAt,
      holdingsOffset: offset, holdingsAudited: targetHoldings.length,
      nextOffset: page.nextOffset,
      deepPoolCount: indexedHoldings.length,
    },
  };
}

export async function runSingleTokenAudit(params: {
  tokenAddress: string;
  simulatedPositionUsd?: number;
  previousSnapshot?: WalletSnapshotMap;
  bypassCache?: boolean;
}): Promise<WalletAuditResponse> {
  const {
    tokenAddress,
    simulatedPositionUsd = 500,
    previousSnapshot = {},
    bypassCache = false,
  } = params;

  const [multiResult, simpleResult, poolResult] = await Promise.all([
    fetchSolanaTokensMulti([tokenAddress], bypassCache),
    fetchSimpleTokenPricesSolanaWithMeta([tokenAddress], bypassCache),
    fetchSolanaTokenPoolsWithMeta(tokenAddress, bypassCache).catch(() => null),
  ]);
  const simplePrices = simpleResult.prices;
  const poolsRes = poolResult?.data;

  const cgToken = multiResult.tokens.find(
    (t) => t.attributes?.address === tokenAddress
  );

  const dexesById = new Map<string, { attributes?: { name?: string } }>();
  let poolsRaw: CgPoolResource[] = poolsRes?.data || [];
  if (poolsRes?.included) {
    const maps = buildIncludedMaps(poolsRes.included);
    maps.dexesById.forEach((v, k) => dexesById.set(k, v));
  }

  if (poolsRaw.length === 0 && cgToken?.relationships?.top_pools?.data) {
    poolsRaw = cgToken.relationships.top_pools.data
      .map((ref) => multiResult.includedPools.get(ref.id))
      .filter((p): p is CgPoolResource => Boolean(p));
  }

  const simpleEntry =
    simplePrices[tokenAddress] || simplePrices[tokenAddress.toLowerCase()];
  const simplePriceUsd =
    typeof simpleEntry?.usd === 'number' ? simpleEntry.usd : null;

  const priceUsd =
    toFiniteNumber(cgToken?.attributes?.price_usd, 0) ||
    (simplePriceUsd && simplePriceUsd > 0 ? simplePriceUsd : 0);

  const decimals = Number(cgToken?.attributes?.decimals ?? 6);
  const effectivePositionUsd =
    Number.isFinite(simulatedPositionUsd) && simulatedPositionUsd > 0
      ? simulatedPositionUsd
      : 0;
  const simulatedUiAmount =
    priceUsd > 0 && effectivePositionUsd > 0 ? effectivePositionUsd / priceUsd : 0;

  const nowMs = Date.now();
  const audited = evaluateTokenAudit({
    holding: {
      mint: tokenAddress,
      rawAmount: '0',
      decimals,
      uiAmount: simulatedUiAmount,
      program: 'spl-token',
    },
    cgToken,
    poolsRaw,
    dexesById,
    simplePriceUsd,
    previousSnapshot: previousSnapshot[tokenAddress],
    nowMs,
  });

  const snapshotToSave: WalletSnapshotMap = {};
  if (audited.pools.length > 0 || audited.totalReserveInUsd > 0) {
    snapshotToSave[audited.mint] = {
      mint: audited.mint,
      totalReserveInUsd: audited.totalReserveInUsd,
      primaryPoolAddress: audited.pools[0]?.poolAddress || null,
      pools: audited.pools.slice(0, 10).map((p) => ({
        poolAddress: p.poolAddress,
        reserveInUsd: p.reserveInUsd,
        dexName: p.dexName,
      })),
      updatedAt: nowMs,
    };
  }

  return {
    walletAddress: tokenAddress,
    isDemo: false,
    tokens: [audited],
    summary: {
      totalSplAccounts: 1,
      enrichedTokens: cgToken ? 1 : 0,
      unindexedTokens: cgToken ? 0 : 1,
      totalPositionUsd: audited.positionUsd,
      highSlippageCount: audited.slippageRisk === 'HIGH' ? 1 : 0,
      newPoolAlertCount: audited.migration.hasNewPoolAlert ? 1 : 0,
      liquidityMigrationCount: audited.migration.hasLiquidityMigration ? 1 : 0,
      coingeckoListedCount: audited.coingeckoListed ? 1 : 0,
    },
    snapshotToSave,
    meta: {
      cached: false,
      generatedAt: nowMs,
      dataSource: multiResult.dataSource,
      marketFetchedAt: multiResult.fetchedAt,
      simplePriceFetchedAt: simpleResult.fetchedAt,
      poolFetchedAt: poolResult?.fetchedAt ?? null,
    },
  };
}
