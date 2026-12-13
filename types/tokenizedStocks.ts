export type StockCategory =
  | 'Tokenized stock'
  | 'Tokenized ETF'
  | 'Tokenized equity indices'
  | 'Synthetic equity exposure'
  | 'Other equity-linked instrument';

export type StockBackingModel =
  | 'Physically backed'
  | 'Synthetic'
  | 'Derivative-based'
  | 'Other'
  | 'Unknown';

export type StockVerificationStatus =
  | 'verified'
  | 'unverified'
  | 'excluded';

export interface StockIssuer {
  slug: string;
  name: string;
  platform: string;
  website: string | null;
  documentationUrl: string | null;
  logoUrl: string | null;
  backingModel: StockBackingModel;
  legalIssuer: string | null;
  custodian: string | null;
}

export interface StockUnderlying {
  id: string;
  name: string;
  ticker: string;
  isin: string | null;
  sector: string | null;
  website: string | null;
}

export interface TokenizedStock {
  mintAddress: string;
  coingeckoId: string;
  tokenTicker: string;
  companyName: string;
  underlyingTicker: string;
  issuer: StockIssuer;
  category: StockCategory;
  backingModel: StockBackingModel;
  verificationStatus: StockVerificationStatus;
  verificationSource: string;
  verifiedAt: number;
  tokenPriceUsd: number | null;
  marketCapUsd: number | null;
  volume24hUsd: number | null;
  liquidityUsd: number | null;
  holders: number | null;
  change1hPct: number | null;
  change24hPct: number | null;
  change7dPct: number | null;
  change30dPct: number | null;
  listingDate: number | null;
  logoUrl: string | null;
  issuerLogoUrl: string | null;
  officialDocumentationUrl: string | null;
  solscanUrl: string;
  coingeckoUrl: string;
  geckoterminalUrl: string;
  underlyingReferencePriceUsd: number | null;
  premiumDiscountPct: number | null;
  stale: boolean;
  lastObservedAt: number | null;
  marketSource?: string | null;
}

export interface StockOverview {
  period: string;
  totals: {
    verifiedStocks: number;
    verifiedEtfs: number;
    activeIssuers: number;
    marketCapUsd: number | null;
    volume24hUsd: number | null;
    dexLiquidityUsd: number | null;
    new24h: number | null;
    new7d: number | null;
  };
  coverage: {
    marketCapComplete: boolean;
    volumeComplete: boolean;
    liquidityComplete: boolean;
  };
  assets: TokenizedStock[];
  traditionalReferenceStatus: 'unavailable';
  generatedAt: number;
  dataSource: 'CoinGecko and GeckoTerminal public/onchain APIs; official xStocks registry';
}
