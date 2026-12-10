export interface CgTxWindow {
  buys: number;
  sells: number;
  buyers: number;
  sellers: number;
}

export interface CgTransactionsMap {
  m5?: CgTxWindow;
  m15?: CgTxWindow;
  m30?: CgTxWindow;
  h1?: CgTxWindow;
  h6?: CgTxWindow;
  h24?: CgTxWindow;
}

export interface CgTimeframeValues {
  m5?: string | number | null;
  m15?: string | number | null;
  m30?: string | number | null;
  h1?: string | number | null;
  h6?: string | number | null;
  h24?: string | number | null;
}

export interface CgPoolAttributes {
  address: string;
  name: string;
  pool_created_at?: string | null;
  base_token_price_usd?: string | null;
  base_token_price_native_currency?: string | null;
  quote_token_price_usd?: string | null;
  quote_token_price_native_currency?: string | null;
  fdv_usd?: string | null;
  market_cap_usd?: string | null;
  reserve_in_usd?: string | null;
  price_change_percentage?: CgTimeframeValues;
  volume_usd?: CgTimeframeValues;
  transactions?: CgTransactionsMap;
}

export interface CgRelationshipRef {
  data?: {
    id: string;
    type: string;
  } | null;
}

export interface CgRelationshipMultiRef {
  data?: Array<{
    id: string;
    type: string;
  }>;
}

export interface CgPoolResource {
  id: string;
  type: 'pool';
  attributes: CgPoolAttributes;
  relationships?: {
    base_token?: CgRelationshipRef;
    quote_token?: CgRelationshipRef;
    network?: CgRelationshipRef;
    dex?: CgRelationshipRef;
  };
}

export interface CgLaunchpadDetails {
  graduation_percentage?: number | null;
  completed?: boolean | null;
  completed_at?: string | null;
  migrated_destination_pool_address?: string | null;
}

export interface CgTokenAttributes {
  address: string;
  name?: string | null;
  symbol?: string | null;
  decimals?: number | null;
  image_url?: string | null;
  coingecko_coin_id?: string | null;
  price_usd?: string | null;
  fdv_usd?: string | null;
  total_reserve_in_usd?: string | null;
  market_cap_usd?: string | null;
  volume_usd?: CgTimeframeValues;
  launchpad_details?: CgLaunchpadDetails | null;
  last_trade_timestamp?: string | number | null;
}

export interface CgTokenResource {
  id: string;
  type: 'token';
  attributes: CgTokenAttributes;
  relationships?: {
    top_pools?: CgRelationshipMultiRef;
  };
}

export interface CgDexResource {
  id: string;
  type: 'dex';
  attributes: {
    name?: string;
  };
}

export type CgIncludedResource =
  | CgTokenResource
  | CgDexResource
  | CgPoolResource
  | {
      id: string;
      type: string;
      attributes: Record<string, unknown>;
    };

export interface CgJsonApiResponse<T> {
  data: T;
  included?: CgIncludedResource[];
  meta?: Record<string, unknown>;
}

// [timestamp_sec, open, high, low, close, volume_usd]
export type CgOhlcvTuple = [number, number, number, number, number, number];

export interface CgOhlcvResponse {
  data?: {
    id: string;
    type: string;
    attributes?: {
      ohlcv_list?: CgOhlcvTuple[];
    };
  };
}

// ============================================================================
// Feature 1: Long-Tail Accumulation Radar Types
// ============================================================================

export type AccumulationTier =
  | 'Strong Accumulation'
  | 'Steady Accumulation'
  | 'Early Watch'
  | 'Filtered';

export interface AccumulationCriteriaStatus {
  buyPressure: boolean;
  volumeAcceleration: boolean;
  lowPriceDrift: boolean;
  liquiditySafety: boolean;
}

export interface AccumulationRadarMetrics {
  buyPressureRatio1h: number;
  buyerSellerRatio6h: number;
  h1Buys: number;
  h1Sells: number;
  h1Buyers: number;
  h1Sellers: number;
  h6Buys: number;
  h6Sells: number;
  h6Buyers: number;
  h6Sellers: number;
  avgHourlyVolLast3h: number;
  avgHourlyVolPrev9h: number;
  volumeAccelerationRatio: number;
  volumeSurgePct: number;
  priceDrift6hPct: number;
  reserveInUsd: number;
  volume24hUsd: number;
  volumeToReserveRatio24h: number;
  fdvUsd: number | null;
  priceUsd: number;
  candleCount: number;
}

export interface AccumulationSignalItem {
  poolAddress: string;
  poolName: string;
  tokenAddress: string;
  tokenName: string;
  tokenSymbol: string;
  tokenImage: string | null;
  coingeckoCoinId: string | null;
  dexId: string;
  dexName: string;
  poolCreatedAt: string | null;
  source: 'new_pools' | 'trending_pools' | 'both';
  accumulationScore: number;
  tier: AccumulationTier;
  passedAllCriteria: boolean;
  criteria: AccumulationCriteriaStatus;
  scoreBreakdown: {
    buyerImbalanceScore: number; // 0..40
    volumeAccelerationScore: number; // 0..35
    priceStabilityScore: number; // 0..25
  };
  metrics: AccumulationRadarMetrics;
  geckoTerminalUrl: string;
  jupiterSwapUrl: string;
}

export interface AccumulationRadarResponse {
  signals: AccumulationSignalItem[];
  candidates: AccumulationSignalItem[];
  meta: {
    scannedPools: number;
    corridorPools: number;
    evaluatedPools: number;
    passedCount: number;
    minLiquidityUsd: number;
    maxLiquidityUsd: number;
    cached: boolean;
    cacheExpiresAt: number;
    generatedAt: number;
    dataSource: 'coingecko-pro' | 'coingecko-demo' | 'geckoterminal-public';
  };
}

// ============================================================================
// Feature 2: Personal Wallet Audit & Liquidity Migration Tracker Types
// ============================================================================

export type SlippageRiskLevel = 'HIGH' | 'MODERATE' | 'LOW' | 'UNKNOWN';

export interface WalletTokenHolding {
  mint: string;
  rawAmount: string;
  decimals: number;
  uiAmount: number;
  program: 'spl-token' | 'token-2022';
}

export interface WalletTokenPoolInfo {
  poolAddress: string;
  poolName: string;
  dexId: string;
  dexName: string;
  poolCreatedAt: string | null;
  reserveInUsd: number;
  volume24hUsd: number;
  priceUsd: number;
  priceChange24hPct: number;
  buys24h: number;
  sells24h: number;
  buyers24h: number;
  sellers24h: number;
  isNew24h: boolean;
  isNew72h: boolean;
  isNewlyDetectedSinceLastScan: boolean;
  reserveChangePctSinceLastScan: number | null;
  geckoTerminalUrl: string;
}

export interface WalletSnapshotPool {
  poolAddress: string;
  reserveInUsd: number;
  dexName: string;
}

export interface WalletSnapshotToken {
  mint: string;
  totalReserveInUsd: number;
  primaryPoolAddress: string | null;
  pools: WalletSnapshotPool[];
  updatedAt: number;
}

export type WalletSnapshotMap = Record<string, WalletSnapshotToken>;

export interface WalletTokenAuditItem {
  mint: string;
  name: string;
  symbol: string;
  imageUrl: string | null;
  decimals: number;
  uiAmount: number;
  priceUsd: number;
  positionUsd: number;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  coingeckoCoinId: string | null;
  coingeckoListed: boolean;
  simplePriceUsd: number | null;
  totalReserveInUsd: number;
  volume24hUsd: number;
  positionShareOfPoolPct: number | null;
  slippageRisk: SlippageRiskLevel;
  slippageWarning: string | null;
  netFlow24h: {
    buys: number;
    sells: number;
    buyers: number;
    sellers: number;
    buyRatioPct: number;
    sentiment: 'Accumulating' | 'Balanced' | 'Distributing' | 'No Activity';
  };
  migration: {
    hasNewPoolAlert: boolean;
    newPoolCount72h: number;
    newlyDetectedPoolsCount: number;
    hasLiquidityMigration: boolean;
    migrationReasons: string[];
    launchpadGraduated: boolean;
    migratedDestinationPool: string | null;
    dexes: string[];
  };
  pools: WalletTokenPoolInfo[];
  primaryPoolUrl: string | null;
  jupiterSwapUrl: string;
  riskScore: number;
  riskScoreBreakdown: {
    liquidity: number;
    migration: number;
    newPool: number;
    distribution: number;
    positionSize: number;
  };
}

export interface WalletAuditResponse {
  walletAddress: string;
  isDemo: boolean;
  tokens: WalletTokenAuditItem[];
  summary: {
    totalSplAccounts: number;
    enrichedTokens: number;
    unindexedTokens: number;
    totalPositionUsd: number;
    highSlippageCount: number;
    newPoolAlertCount: number;
    liquidityMigrationCount: number;
    coingeckoListedCount: number;
  };
  snapshotToSave: WalletSnapshotMap;
  meta: {
    cached: boolean;
    generatedAt: number;
    dataSource: 'coingecko-pro' | 'coingecko-demo' | 'geckoterminal-public';
  };
}
