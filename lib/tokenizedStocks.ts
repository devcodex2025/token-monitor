import { PublicKey } from '@solana/web3.js';
import {
  fetchCoinGeckoCoinList,
  getCachedValue,
  setCachedValue,
  fetchSolanaTokenPools,
  fetchSolanaTokensMulti,
  resolveCoinGeckoConfig,
} from '@/lib/coingecko';
import { upsertStocks } from '@/lib/stocksDb';
import type { CgPoolResource } from '@/types/coingecko';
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

interface DiscoveryResult {
  assets: TokenizedStock[];
  checkedAt: number;
  sourceStatus: string;
  coverageLimitations: string[];
}
const discoveryState = globalThis as unknown as {
  __tokenStockDiscovery?: DiscoveryResult;
  __tokenStockDiscoveryPending?: Promise<DiscoveryResult>;
};

const DISCOVERY_CACHE_TTL_MS = 5 * 60 * 1000;
const DISCOVERY_STALE_TTL_MS = 30 * 60 * 1000;

const backedIssuer: StockIssuer = {
  slug: 'backed-finance',
  name: 'Backed Assets (JE) Limited',
  platform: 'xStocks by Backed',
  website: 'https://xstocks.fi',
  documentationUrl: 'https://assets.backed.fi/products',
  logoUrl: 'https://xstocks-metadata.backed.fi/logos/issuer/backed.png',
  backingModel: 'Physically backed',
  legalIssuer: 'Backed Assets (JE) Limited',
  custodian: null,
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

function backingForAsset(_category: StockCategory): StockBackingModel {
  // A name-derived category does not verify an individual product's backing.
  return 'Unknown';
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

interface OfficialProduct { symbol?: unknown; slug?: unknown; addresses?: { solana?: unknown } }

/** Accept only mint-symbol pairs published by the issuer, never a name heuristic. */
export function parseOfficialSolanaRegistry(html: string): { mints: Map<string, { symbol: string; slug: string | null }>; total: number | null } {
  const match = html.match(/<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!match) throw new Error('Official xStocks registry data is missing');
  let data: { props?: { pageProps?: { products?: { products?: OfficialProduct[]; page?: { totalItems?: number } } } } };
  try { data = JSON.parse(match[1]); } catch { throw new Error('Official xStocks registry data is invalid'); }
  const result = data.props?.pageProps?.products;
  if (!Array.isArray(result?.products)) throw new Error('Official xStocks product list is unavailable');
  const mints = new Map<string, { symbol: string; slug: string | null }>();
  for (const product of result.products) {
    const mint = typeof product.addresses?.solana === 'string' ? canonicalAddress(product.addresses.solana) : null;
    const symbol = typeof product.symbol === 'string' ? product.symbol.trim().toUpperCase() : '';
    if (mint && symbol) mints.set(mint, { symbol, slug: typeof product.slug === 'string' ? product.slug : null });
  }
  if (!mints.size) throw new Error('Official xStocks registry did not contain verifiable Solana mint mappings');
  const total = typeof result.page?.totalItems === 'number' ? result.page.totalItems : null;
  return { mints, total };
}

interface IssuerPage {
  products?: Array<{ symbol?: unknown; deployments?: Array<{ network?: unknown; address?: unknown }> }>;
  page?: { currentPage?: number; totalPages?: number; totalItems?: number };
}

export function parseIssuerProductsPage(page: IssuerPage): Map<string, { symbol: string; slug: string | null }> {
  if (!Array.isArray(page.products)) throw new Error('Issuer product list is unavailable');
  const mints = new Map<string, { symbol: string; slug: string | null }>();
  for (const product of page.products) {
    const symbol = typeof product.symbol === 'string' ? product.symbol.trim().toUpperCase() : '';
    if (!symbol || !Array.isArray(product.deployments)) continue;
    for (const deployment of product.deployments) {
      if (String(deployment.network).toLowerCase() !== 'solana' || typeof deployment.address !== 'string') continue;
      const mint = canonicalAddress(deployment.address.replace(/^svm:/, ''));
      if (mint) mints.set(mint, { symbol, slug: null });
    }
  }
  return mints;
}

async function fetchOfficialRegistry(): Promise<{ mints: Map<string, { symbol: string; slug: string | null }>; total: number | null; complete: boolean }> {
  // This is the issuer's own product endpoint used by xstocks.fi, not a new market provider.
  try {
    const fetchPage = async (page: number): Promise<IssuerPage> => {
      const response = await fetch(`https://api.xstocks.fi/api/v1/quotes/products?page=${page}&pageSize=100`, { cache: 'no-store', signal: AbortSignal.timeout(7_000) });
      if (!response.ok) throw new Error(`Issuer product registry returned HTTP ${response.status}`);
      const result = await response.json() as IssuerPage;
      if (result.page?.currentPage !== page || !Array.isArray(result.products)) throw new Error('Issuer product page is invalid');
      return result;
    };
    const first = await fetchPage(1);
    const totalPages = first.page?.totalPages;
    const total = first.page?.totalItems;
    if (!Number.isInteger(totalPages) || !totalPages || totalPages > 30) throw new Error('Issuer product pagination exceeds supported bounds');
    const pages: IssuerPage[] = [first];
    for (let start = 2; start <= totalPages; start += 4) {
      pages.push(...await Promise.all(Array.from({ length: Math.min(4, totalPages - start + 1) }, (_, index) => fetchPage(start + index))));
    }
    if (pages.some((page) => page.page?.totalPages !== totalPages || page.page?.totalItems !== total)) throw new Error('Issuer product registry changed during pagination');
    const mints = new Map<string, { symbol: string; slug: string | null }>();
    for (const page of pages) for (const [mint, value] of parseIssuerProductsPage(page)) {
      const prior = mints.get(mint);
      if (prior && prior.symbol !== value.symbol) throw new Error('Issuer registry has conflicting mint mappings');
      mints.set(mint, value);
    }
    if (!mints.size) throw new Error('Issuer registry contains no Solana mint mappings');
    return { mints, total: typeof total === 'number' ? total : null, complete: true };
  } catch {
    // A verified first-page subset is preferable to claiming an incomplete registry is complete.
    const response = await fetch('https://xstocks.fi/products', { headers: { accept: 'text/html' }, cache: 'no-store', signal: AbortSignal.timeout(7_000) });
    if (!response.ok) throw new Error(`Official xStocks registry returned HTTP ${response.status}`);
    return { ...parseOfficialSolanaRegistry(await response.text()), complete: false };
  }
}

async function fetchCoinGeckoRegistry(forceRefresh = false): Promise<CoinGeckoListedCoin[]> {
  return fetchCoinGeckoCoinList<CoinGeckoListedCoin>(forceRefresh);
}

async function confirmRpcAccounts(addresses: string[]): Promise<Set<string>> {
  if (addresses.length === 0) return new Set();
  const rpcUrl =
    process.env.SOLANA_RPC_URL ||
    (process.env.HELIUS_API_KEY
      ? `https://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(process.env.HELIUS_API_KEY)}`
      : 'https://api.mainnet-beta.solana.com');

  const confirmed = new Set<string>();
  for (let offset = 0; offset < addresses.length; offset += 100) {
    const chunk = addresses.slice(offset, offset + 100);
    const response = await fetch(rpcUrl, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 'stock-discovery', method: 'getMultipleAccounts',
        params: [chunk, { commitment: 'confirmed', encoding: 'base64' }] }),
      cache: 'no-store', signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) throw new Error(`Solana RPC returned HTTP ${response.status}`);
    const payload = (await response.json()) as { error?: unknown; result?: { value?: Array<{ owner?: string; executable?: boolean; data?: [string, string] } | null> } };
    if (payload.error || !Array.isArray(payload.result?.value) || payload.result.value.length !== chunk.length) throw new Error('Solana RPC returned incomplete account data');
    payload.result.value.forEach((value, index) => {
      if (!value || value.executable || !['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'].includes(value.owner || '')) return;
      const bytes = Array.isArray(value.data) && value.data[1] === 'base64' ? Buffer.from(value.data[0], 'base64') : null;
      if (bytes && bytes.length >= 82 && bytes[45] === 1) confirmed.add(chunk[index]);
    });
  }
  return confirmed;
}

/** Pool price changes describe the base token, so never apply them to the quote token. */
export function getBasePoolChanges(mint: string, pools: CgPoolResource[]): { h1: number | null; h24: number | null } {
  const eligible = pools.filter((pool) => pool.relationships?.base_token?.data?.id === `solana_${mint}`)
    .sort((a, b) => Number(b.attributes?.reserve_in_usd || 0) - Number(a.attributes?.reserve_in_usd || 0));
  const values = eligible[0]?.attributes?.price_change_percentage;
  const parse = (value: unknown) => value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);
  return { h1: parse(values?.h1), h24: parse(values?.h24) };
}

function mapCategoryToType(category: StockCategory): 'stock' | 'etf' | 'index' | 'other' {
  if (category === 'Tokenized stock') return 'stock';
  if (category === 'Tokenized ETF') return 'etf';
  if (category === 'Tokenized equity indices') return 'index';
  return 'other';
}

export async function discoverTokenizedStocks(forceRefresh = false): Promise<DiscoveryResult> {
  const cached = discoveryState.__tokenStockDiscovery;
  if (!forceRefresh && cached) {
    const age = Date.now() - cached.checkedAt;
    if (age < DISCOVERY_CACHE_TTL_MS) return cached;
    if (age < DISCOVERY_STALE_TTL_MS) {
      if (!discoveryState.__tokenStockDiscoveryPending) {
        const bg = collectTokenizedStocks(false)
          .catch(() => cached)
          .finally(() => {
            if (discoveryState.__tokenStockDiscoveryPending === bg) {
              delete discoveryState.__tokenStockDiscoveryPending;
            }
          });
        discoveryState.__tokenStockDiscoveryPending = bg;
      }
      return cached;
    }
  }
  if (discoveryState.__tokenStockDiscoveryPending) return discoveryState.__tokenStockDiscoveryPending;
  const request = collectTokenizedStocks(forceRefresh);
  discoveryState.__tokenStockDiscoveryPending = request;
  try { return await request; }
  finally { if (discoveryState.__tokenStockDiscoveryPending === request) delete discoveryState.__tokenStockDiscoveryPending; }
}

async function stockUniverse(forceRefresh: boolean) {
  const [officialRegistry, registry] = await Promise.all([
    fetchOfficialRegistry(),
    fetchCoinGeckoRegistry(forceRefresh),
  ]);

  const candidates = registry.filter((coin) => {
    const mint = coin.platforms?.solana;
    if (!mint || !canonicalAddress(mint)) return false;
    const issuerRecord = officialRegistry.mints.get(mint);
    return Boolean(issuerRecord && issuerRecord.symbol === coin.symbol.toUpperCase());
  });

  const uniqueCandidates = new Map<
    string,
    CoinGeckoListedCoin
  >();
  for (const candidate of candidates) {
    const mint = candidate.platforms?.solana;
    if (mint) uniqueCandidates.set(mint, candidate);
  }

  return { officialRegistry, uniqueCandidates };
}

// A single chart must not fetch market snapshots for the entire issuer registry.
export async function stockChoices() {
  const cached = discoveryState.__tokenStockDiscovery;
  if (cached && Date.now() - cached.checkedAt < DISCOVERY_CACHE_TTL_MS) return cached.assets;
  type Choice = Pick<TokenizedStock, 'mintAddress' | 'tokenTicker' | 'underlyingTicker' | 'companyName'>;
  const key = 'verified-stock-choices:' + resolveCoinGeckoConfig().dataSource;
  const prior = getCachedValue<Choice[]>(key);
  if (prior) return prior.value;
  const { uniqueCandidates } = await stockUniverse(false);
  const confirmed = await confirmRpcAccounts([...uniqueCandidates.keys()]);
  const choices = [...uniqueCandidates].flatMap(([mintAddress, coin]) => {
    if (!confirmed.has(mintAddress)) return [];
    const tokenTicker = coin.symbol.toUpperCase();
    return [{ mintAddress, tokenTicker, underlyingTicker: toUnderlyingTicker(tokenTicker),
      companyName: companyName(coin.name) }];
  });
  if (choices.length) setCachedValue(key, choices, DISCOVERY_CACHE_TTL_MS);
  return choices;
}

async function collectTokenizedStocks(forceRefresh: boolean): Promise<DiscoveryResult> {
  const { officialRegistry, uniqueCandidates } = await stockUniverse(forceRefresh);
  const mints = Array.from(uniqueCandidates.keys());
  const [confirmedMints, settledMarket] = await Promise.all([
    confirmRpcAccounts(mints),
    fetchSolanaTokensMulti(mints, forceRefresh)
      .then((value) => ({ ok: true as const, value }))
      .catch(() => ({ ok: false as const })),
  ]);
  const verifiedCandidates = Array.from(uniqueCandidates.entries()).filter(([mint]) =>
    confirmedMints.has(mint)
  );

  let marketResult: Awaited<ReturnType<typeof fetchSolanaTokensMulti>>;
  let marketUnavailable = false;
  if (settledMarket.ok) {
    marketResult = settledMarket.value;
  } else {
    marketUnavailable = true;
    marketResult = {
      tokens: [],
      includedPools: new Map(),
      dataSource: resolveCoinGeckoConfig().dataSource,
      fetchedAt: null,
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

    const includedPools = topPools.map((ref) => marketResult.includedPools.get(ref.id)).filter((pool): pool is CgPoolResource => Boolean(pool));
    const changes = getBasePoolChanges(mint, includedPools);
    const category = categoryForAsset(coin.name);
    const now = Date.now();
    const symbol = coin.symbol.toUpperCase();
    const companyNameValue = companyName(coin.name);
    const underlyingTicker = toUnderlyingTicker(symbol);
    const priceUsd = tokenAttributes?.price_usd
      ? Number(tokenAttributes.price_usd)
      : null;
    const marketCapUsd = tokenAttributes?.market_cap_usd
      ? Number(tokenAttributes.market_cap_usd)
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
        'The issuer publishes this exact symbol and Solana mint; CoinGecko agrees and Solana RPC confirms an initialized token mint.',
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
      change1hPct: changes.h1,
      change24hPct: changes.h24,
      change7dPct: null,
      change30dPct: null,
      listingDate: null,
      logoUrl: tokenAttributes?.image_url?.startsWith('https://') ? tokenAttributes.image_url : `/api/stocks/logo/${encodeURIComponent(symbol)}`,
      issuerLogoUrl: backedIssuer.logoUrl,
      officialDocumentationUrl: backedIssuer.documentationUrl,
      solscanUrl: `https://solscan.io/token/${mint}`,
      coingeckoUrl: `https://www.coingecko.com/en/coins/${coin.id}`,
      geckoterminalUrl: `https://www.geckoterminal.com/solana/tokens/${mint}`,
      underlyingReferencePriceUsd: null,
      premiumDiscountPct: null,
      stale: market === undefined,
      lastObservedAt: market === undefined ? null : marketResult.fetchedAt,
      marketSource: market === undefined ? null : marketResult.dataSource,
    };
    assets.push(asset);
  }

  if (process.env.DATABASE_URL) {
    try {
      await upsertStocks(assets);
    } catch (err) {
      console.warn('Unable to persist tokenized stocks snapshot:', err instanceof Error ? err.message : 'Unknown error');
    }
  }
  const coverageLimitations = [
    ...(marketUnavailable ? ['CoinGecko/GeckoTerminal market enrichment failed; prices and market metrics are unavailable.'] : []),
    officialRegistry.complete
      ? 'Issuer product pages were traversed at fetch time; only mint/symbol pairs also listed by CoinGecko and confirmed by Solana RPC are included.'
      : 'Issuer product pagination was unavailable; only exact pairs from the first xStocks products page are included.',
    'Ondo candidates are excluded until a verified Solana mint is resolved.',
    'Traditional equity reference prices and premium/discount are unavailable.',
    '1h/24h price changes use the highest-liquidity included pool where the asset is the base token; 7d/30d changes are unavailable.',
    'Holder counts and listing dates require provider coverage.',
  ];
  const discoveryCache: DiscoveryResult = {
    assets, checkedAt: Date.now(), coverageLimitations,
    sourceStatus: assets.length > 0
      ? `Official-registry${officialRegistry.complete ? '' : ' first-page subset'}, CoinGecko mapping, and Solana-RPC verification completed${marketUnavailable ? '; market enrichment unavailable' : ''}`
      : 'No issuer/CoinGecko/Solana-RPC mapping was verified',
  };
  discoveryState.__tokenStockDiscovery = discoveryCache;
  return discoveryCache;

}

export function getStockByMint(
  assets: TokenizedStock[],
  mintAddress: string
): TokenizedStock | null {
  return assets.find((asset) => asset.mintAddress === mintAddress) || null;
}
