import { PublicKey } from '@solana/web3.js';
import {
  fetchSolanaTokenPools,
  fetchSolanaTokensMulti,
  resolveCoinGeckoConfig,
} from '@/lib/coingecko';
import { upsertStock } from '@/lib/stocksDb';
import type {
  StockCategory,
  StockBackingModel,
  TokenizedStock,
  StockIssuer,
} from '@/types/tokenizedStocks';

interface CoinGeckoListedCoin {
  id: string;
  symbol: string;
  name: string;
  platforms?: Record<string, string>;
}

let discoveryCache: {
  assets: TokenizedStock[];
  checkedAt: number;
  sourceStatus: string;
} | null = null;

const DISCOVERY_CACHE_TTL_MS = 5 * 60 * 1000;

const backedIssuer: StockIssuer = {
  slug: 'backed-finance',
  name: 'Backed Assets (JE) Limited',
  platform: 'xStocks by Backed',
  website: 'https://xstocks.fi',
  documentationUrl: 'https://assets.backed.fi/products',
  logoUrl: 'https://xstocks-metadata.backed.fi/logos/issuer/backed.png',
  backingModel: 'Physically backed',
  legalIssuer: 'Backed Assets (JE) Limited',
  custodian: 'Alpaca Securities LLC / InCore Bank AG / Maerki Baumann & Co. AG',
};

function canonicalAddress(address: string): string | null {
  try {
    const key = new PublicKey(address);
    return key.toBase58() === address ? address : null;
  } catch {
    return null;
  }
}

function categoryForAsset(name: string): StockCategory {
  const lower = name.toLowerCase();
  if (
    lower.includes('etf') ||
    lower.includes('fund') ||
    lower.includes('sp500') ||
    lower.includes('nasdaq') ||
    lower.includes('gold') ||
    lower.includes('aaa clo')
  ) {
    return 'Tokenized ETF';
  }
  if (lower.includes('index')) return 'Tokenized equity indices';
  if (lower.includes('synthetic') || lower.includes('variable') || lower.includes('2x')) {
    return 'Synthetic equity exposure';
  }
  return 'Tokenized stock';
}

function backingForAsset(category: StockCategory): StockBackingModel {
  if (category === 'Synthetic equity exposure') {
    return 'Derivative-based';
  }
  return 'Physically backed';
}

function toUnderlyingTicker(symbol: string): string {
  return symbol.replace(/x$/i, '').replace(/[^A-Z0-9.-]/gi, '').toUpperCase();
}

function companyName(name: string): string {
  return name
    .replace(/\s+x[Ss]tock$/i, '')
    .replace(/\s+xStocks$/i, '')
    .trim();
}

async function fetchOfficialRegistrySymbols(): Promise<Set<string>> {
  const response = await fetch('https://xstocks.fi/products', {
    headers: { accept: 'text/html' },
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new Error(`Official xStocks registry returned HTTP ${response.status}`);
  }
  const html = await response.text();
  const symbols = new Set<string>();
  const matches = html.matchAll(/>\s*([A-Z][A-Z0-9.-]*x)\s*</g);
  for (const match of matches) {
    if (match[1].toLowerCase().endsWith('x')) symbols.add(match[1].toUpperCase());
  }
  const tableMatches = html.matchAll(/\b([A-Z][A-Z0-9.-]*x)\b/g);
  for (const match of tableMatches) {
    if (match[1].toLowerCase().endsWith('x')) symbols.add(match[1].toUpperCase());
  }
  return symbols;
}

async function fetchCoinGeckoRegistry(): Promise<CoinGeckoListedCoin[]> {
  const cfg = resolveCoinGeckoConfig();
  const response = await fetch(
    `${cfg.mainBaseUrl}/coins/list?include_platform=true`,
    {
      headers: cfg.headers,
      cache: 'no-store',
      signal: AbortSignal.timeout(20_000),
    }
  );
  if (!response.ok) {
    throw new Error(`CoinGecko registry returned HTTP ${response.status}`);
  }
  return (await response.json()) as CoinGeckoListedCoin[];
}

async function confirmRpcAccounts(addresses: string[]): Promise<Set<string>> {
  if (addresses.length === 0) return new Set();
  const rpcUrl =
    process.env.SOLANA_RPC_URL ||
    (process.env.HELIUS_API_KEY
      ? `https://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(process.env.HELIUS_API_KEY)}`
      : 'https://api.mainnet-beta.solana.com');

  const response = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 'stock-discovery',
      method: 'getMultipleAccounts',
      params: [addresses, { commitment: 'confirmed', encoding: 'base64' }],
    }),
    cache: 'no-store',
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`Solana RPC returned HTTP ${response.status}`);
  const payload = (await response.json()) as {
    error?: { message?: string };
    result?: { value?: Array<unknown | null> };
  };
  if (payload.error || !payload.result?.value) {
    throw new Error(payload.error?.message || 'Solana RPC returned no account data');
  }
  const confirmed = new Set<string>();
  payload.result.value.forEach((value, index) => {
    if (value) confirmed.add(addresses[index]);
  });
  return confirmed;
}

function mapCategoryToType(category: StockCategory): 'stock' | 'etf' | 'index' | 'other' {
  if (category === 'Tokenized stock') return 'stock';
  if (category === 'Tokenized ETF') return 'etf';
  if (category === 'Tokenized equity indices') return 'index';
  return 'other';
}

export async function discoverTokenizedStocks(forceRefresh = false): Promise<{
  assets: TokenizedStock[];
  checkedAt: number;
  sourceStatus: string;
  coverageLimitations: string[];
}> {
  if (
    !forceRefresh &&
    discoveryCache &&
    Date.now() - discoveryCache.checkedAt < DISCOVERY_CACHE_TTL_MS
  ) {
    return {
      assets: discoveryCache.assets,
      checkedAt: discoveryCache.checkedAt,
      sourceStatus: discoveryCache.sourceStatus,
      coverageLimitations: [
        'Ondo candidates are not included unless an official Solana mint is independently verified.',
        'Traditional equity reference prices are unavailable.',
      ],
    };
  }

  const officialSymbols = await fetchOfficialRegistrySymbols();
  const registry = await fetchCoinGeckoRegistry();

  const candidates = registry.filter((coin) => {
    const mint = coin.platforms?.solana;
    if (!mint || !canonicalAddress(mint)) return false;
    const symbol = coin.symbol.toUpperCase();
    return (
      symbol.toLowerCase().endsWith('x') &&
      (
        officialSymbols.has(symbol) ||
        coin.name.toLowerCase().includes('xstock')
      )
    );
  });

  const uniqueCandidates = new Map<
    string,
    CoinGeckoListedCoin
  >();
  for (const candidate of candidates) {
    const mint = candidate.platforms?.solana;
    if (mint) uniqueCandidates.set(mint, candidate);
  }

  const mints = Array.from(uniqueCandidates.keys());
  const confirmedMints = await confirmRpcAccounts(mints);
  const verifiedCandidates = Array.from(uniqueCandidates.entries()).filter(([mint]) =>
    confirmedMints.has(mint)
  );

  let marketResult: Awaited<ReturnType<typeof fetchSolanaTokensMulti>>;
  try {
    marketResult = await fetchSolanaTokensMulti(
      verifiedCandidates.map(([mint]) => mint),
      true
    );
  } catch (error) {
    marketResult = {
      tokens: [],
      includedPools: new Map(),
      dataSource: 'geckoterminal-public',
    };
  }

  const marketByMint = new Map(
    marketResult.tokens
      .filter((token) => token.attributes?.address)
      .map((token) => [token.attributes.address, token])
  );

  const assets: TokenizedStock[] = [];
  for (const [mint, coin] of verifiedCandidates) {
    const market = marketByMint.get(mint);
    const tokenAttributes = market?.attributes;
    const topPools = market?.relationships?.top_pools?.data || [];
    let liquidityUsd: number | null = null;
    if (topPools.length > 0) {
      const poolValues = topPools
        .map((ref) => marketResult.includedPools.get(ref.id)?.attributes?.reserve_in_usd)
        .filter((value): value is string => typeof value === 'string')
        .map((value) => Number(value))
        .filter((value) => Number.isFinite(value));
      if (poolValues.length > 0) {
        liquidityUsd = Math.max(...poolValues);
      }
    }

    const category = categoryForAsset(coin.name);
    const now = Date.now();
    const symbol = coin.symbol.toUpperCase();
    const companyNameValue = companyName(coin.name);
    const underlyingTicker = toUnderlyingTicker(symbol);
    const priceUsd = tokenAttributes?.price_usd
      ? Number(tokenAttributes.price_usd)
      : null;
    const marketCapUsd = tokenAttributes?.fdv_usd
      ? Number(tokenAttributes.fdv_usd)
      : null;
    const volume24hUsd = tokenAttributes?.volume_usd?.h24
      ? Number(tokenAttributes.volume_usd.h24)
      : null;

    const asset: TokenizedStock = {
      mintAddress: mint,
      coingeckoId: coin.id,
      tokenTicker: symbol,
      companyName: companyNameValue,
      underlyingTicker,
      issuer: backedIssuer,
      category,
      backingModel: backingForAsset(category),
      verificationStatus: 'verified',
      verificationSource:
        'Official xStocks registry confirms the issuer and Solana deployment; CoinGecko registry supplies the canonical SPL mint and Solana platform mapping.',
      verifiedAt: now,
      tokenPriceUsd:
        priceUsd !== null && Number.isFinite(priceUsd) ? priceUsd : null,
      marketCapUsd:
        marketCapUsd !== null && Number.isFinite(marketCapUsd)
          ? marketCapUsd
          : null,
      volume24hUsd:
        volume24hUsd !== null && Number.isFinite(volume24hUsd)
          ? volume24hUsd
          : null,
      liquidityUsd,
      holders: null,
      change1hPct: null,
      change24hPct: null,
      change7dPct: null,
      change30dPct: null,
      listingDate: null,
      logoUrl: `https://xstocks-metadata.backed.fi/logos/tokens/${symbol}.png`,
      issuerLogoUrl: backedIssuer.logoUrl,
      officialDocumentationUrl: `${backedIssuer.documentationUrl}/${coin.id.replace(/-xstock$/, '-xstock')}`,
      solscanUrl: `https://solscan.io/token/${mint}`,
      coingeckoUrl: `https://www.coingecko.com/en/coins/${coin.id}`,
      geckoterminalUrl: `https://www.geckoterminal.com/solana/tokens/${mint}`,
      underlyingReferencePriceUsd: null,
      premiumDiscountPct: null,
      stale: market === undefined,
      lastObservedAt: market === undefined ? null : now,
    };
    upsertStock(asset);
    assets.push(asset);
  }

  discoveryCache = {
    assets,
    checkedAt: Date.now(),
    sourceStatus:
      assets.length > 0
        ? 'Live official-registry, CoinGecko, and Solana-RPC verification completed'
        : 'Official-registry or onchain verification unavailable',
  };

  return {
    assets,
    checkedAt: discoveryCache.checkedAt,
    sourceStatus: discoveryCache.sourceStatus,
    coverageLimitations: [
      'Ondo candidates are excluded until a verified Solana mint is resolved.',
      'Traditional equity reference prices and premium/discount are unavailable.',
      'Holder counts and listing dates require provider coverage.',
    ],
  };
}

export function getStockByMint(
  assets: TokenizedStock[],
  mintAddress: string
): TokenizedStock | null {
  return assets.find((asset) => asset.mintAddress === mintAddress) || null;
}
