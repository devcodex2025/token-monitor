import { PublicKey } from '@solana/web3.js';
import { legacyPriceCents, parseUsdPriceUnits, priceUnitsToCents } from '@/lib/portfolioAccounting';
import {
  fetchSimpleTokenPricesSolanaWithMeta,
  fetchSolanaOnchainPrices,
  fetchSolanaTokensMulti,
  resolveCoinGeckoConfig,
} from '@/lib/coingecko';

export interface PortfolioQuote {
  mintAddress: string;
  name: string;
  symbol: string;
  issuer: string | null;
  priceUsdCents: bigint;
  priceUsdUnits: bigint;
  legacyPriceAccurate: boolean;
  marketCapUsdCents: bigint | null;
  volume24hUsdCents: bigint | null;
  liquidityUsdCents: bigint | null;
  dataSource: string;
  quoteTimestamp: number;
  marketTimestamp?: number | null;
  stale: boolean;
  freshnessSeconds: number;
}

export function canonicalMintAddress(address: string): string | null {
  try {
    const key = new PublicKey(address);
    return key.toBase58() === address ? address : null;
  } catch {
    return null;
  }
}

export function parseUsdToCentsForQuote(value: unknown): bigint | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const text = String(value).trim();
  if (!text) return null;
  const numeric = Number(text);
  if (!Number.isFinite(numeric)) return null;
  if (numeric < 0) return null;
  return BigInt(Math.round(numeric * 100));
}

type PortfolioMarket = Awaited<ReturnType<typeof fetchSolanaTokensMulti>>;
type DatedPrice = { units: bigint; timestamp: number; onchain: boolean };
const maxExecutionAge = 60_000;

function parseDatedPrice(price: unknown, seconds: unknown, onchain = false): DatedPrice | null {
  const epoch = typeof seconds === 'string' && /^\d+$/.test(seconds) ? Number(seconds) : seconds;
  if (typeof epoch !== 'number' || !Number.isSafeInteger(epoch) || epoch <= 0) return null;
  const timestamp = epoch * 1000;
  if (timestamp > Date.now()) return null;
  const numericPrice = typeof price === 'string' && /^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(price) ? Number(price) : price;
  if (typeof numericPrice !== 'number' || !Number.isFinite(numericPrice) || numericPrice <= 0) return null;
  const units = (typeof price === 'string' ? parseUsdPriceUnits(price) : null) ?? parseUsdPriceUnits(numericPrice);
  return units && units > 0n ? { units, timestamp, onchain } : null;
}

async function loadDatedPrices(mints: string[], bypassCache: boolean, maxAge: number) {
  const { prices } = await fetchSimpleTokenPricesSolanaWithMeta(mints, bypassCache);
  const selected = new Map<string, DatedPrice>();
  const needsOnchain = mints.filter(mint => {
    const price = parseDatedPrice(prices[mint]?.usd, prices[mint]?.last_updated_at);
    if (price) selected.set(mint, price);
    return !price || Date.now() - price.timestamp >= maxAge;
  });
  const onchain = await fetchSolanaOnchainPrices(needsOnchain, bypassCache).catch(() => null);
  for (const mint of needsOnchain) {
    const price = parseDatedPrice(onchain?.token_prices?.[mint], onchain?.last_trade_timestamp?.[mint], true);
    if (price && price.timestamp > (selected.get(mint)?.timestamp ?? 0)) selected.set(mint, price);
  }
  return selected;
}

function buildPortfolioQuote(
  mint: string,
  price: DatedPrice | undefined,
  token: PortfolioMarket['tokens'][number] | undefined,
  market: PortfolioMarket | null,
  maxFreshnessMs: number,
): PortfolioQuote | null {
  if (!price) return null;
  const { units: priceUsdUnits, timestamp } = price;
  const priceUsdCents = priceUnitsToCents(priceUsdUnits);
  const ageMs = Date.now() - timestamp;
  const attrs = token?.attributes;
  let liquidity: bigint | null = null;
  for (const { id } of token?.relationships?.top_pools?.data ?? []) {
    const reserve = parseUsdToCentsForQuote(market?.includedPools.get(id)?.attributes?.reserve_in_usd);
    if (reserve !== null) liquidity = (liquidity ?? 0n) + reserve;
  }
  const source = market?.dataSource ?? resolveCoinGeckoConfig().dataSource;
  return {
    mintAddress: mint,
    name: attrs?.name || mint.slice(0, 6),
    symbol: attrs?.symbol || mint.slice(0, 6),
    issuer: null,
    priceUsdCents,
    priceUsdUnits,
    legacyPriceAccurate: legacyPriceCents(priceUsdUnits) !== null,
    marketCapUsdCents: parseUsdToCentsForQuote(attrs?.market_cap_usd),
    volume24hUsdCents: parseUsdToCentsForQuote(attrs?.volume_usd?.h24),
    liquidityUsdCents: liquidity,
    dataSource: source === 'geckoterminal-public' ? 'GeckoTerminal public API'
      : price.onchain ? 'CoinGecko Onchain' : `CoinGecko ${source}`,
    quoteTimestamp: timestamp,
    marketTimestamp: market?.fetchedAt ?? null,
    stale: ageMs < 0 || ageMs >= maxFreshnessMs,
    freshnessSeconds: Math.max(0, Math.floor(ageMs / 1000)),
  };
}

const stockEstimateAge = 60 * 60_000;
type AllocationEstimate = Pick<PortfolioQuote, 'priceUsdUnits' | 'quoteTimestamp' | 'stale'> & { reference?: boolean };

async function addStockReferences(mints: string[], quotes: Map<string, AllocationEstimate>) {
  if (!mints.length) return;
  try {
    const response = await fetch('https://api.jup.ag/price/v3?ids=' + mints.join(','), {
      cache: 'no-store',
      signal: AbortSignal.timeout(4000),
      headers: process.env.JUPITER_API_KEY ? { 'x-api-key': process.env.JUPITER_API_KEY } : {},
    });
    if (!response.ok) return;
    const data = await response.json();
    for (const mint of mints) {
      // stockData.updatedAt dates the underlying stock, never the token's usdPrice.
      const stock = data?.[mint]?.stockData;
      if (stock?.id !== 'xstocks' || typeof stock.updatedAt !== 'string' ||
          typeof stock.price !== 'number' || !Number.isFinite(stock.price) || stock.price <= 0) continue;
      const quoteTimestamp = Date.parse(stock.updatedAt);
      const age = Date.now() - quoteTimestamp;
      if (!Number.isFinite(age) || age < 0 || age >= stockEstimateAge) continue;
      const priceUsdUnits = parseUsdPriceUnits(stock.price);
      if (priceUsdUnits && priceUsdUnits > 0n) {
        quotes.set(mint, {priceUsdUnits, quoteTimestamp, stale: age >= maxExecutionAge, reference: true});
      }
    }
  } catch {
    // Keep valid token estimates. Missing positions must still block checkout.
  }
}

// These estimates are only for splitting a user-entered budget, never for execution.
export async function getAllocationQuotes(addresses: string[], stocks: boolean) {
  const mints = [...new Set(addresses.filter(address => canonicalMintAddress(address)))];
  const batches = [];
  for (let i = 0; i < mints.length; i += 30) {
    // Still seek a newer on-chain trade whenever the simple price is over a minute old.
    batches.push(loadDatedPrices(mints.slice(i, i + 30), true, maxExecutionAge));
  }
  const quotes = new Map<string, AllocationEstimate>();
  const maxAge = stocks ? stockEstimateAge : maxExecutionAge;
  for (const batch of await Promise.all(batches)) {
    for (const [mint, price] of batch) {
      const quote = buildPortfolioQuote(mint, price, undefined, null, maxExecutionAge);
      if (quote && Date.now() - quote.quoteTimestamp < maxAge) quotes.set(mint, quote);
    }
  }
  if (stocks) {
    const missing = mints.filter(mint => !quotes.has(mint));
    for (let i = 0; i < missing.length; i += 50) {
      await addStockReferences(missing.slice(i, i + 50), quotes);
    }
  }
  return quotes;
}

export async function getPortfolioImportQuotes(mints: string[]): Promise<Map<string, PortfolioQuote>> {
  const batches: Promise<Array<PortfolioQuote | null>>[] = [];
  for (let start = 0; start < mints.length; start += 30) {
    const batch = mints.slice(start, start + 30);
    batches.push((async () => {
      const [market, prices] = await Promise.all([
        fetchSolanaTokensMulti(batch, true).catch(() => null),
        loadDatedPrices(batch, true, maxExecutionAge),
      ]);
      const tokens = new Map<string, PortfolioMarket['tokens'][number]>();
      for (const token of market?.tokens ?? []) {
        if (token.attributes?.address) tokens.set(token.attributes.address, token);
      }
      return batch.map(mint => buildPortfolioQuote(mint, prices.get(mint), tokens.get(mint), market, maxExecutionAge));
    })());
  }
  const quotes = (await Promise.all(batches)).flat();
  return new Map(quotes.flatMap((quote) => quote ? [[quote.mintAddress, quote] as const] : []));
}

export async function getPortfolioQuote(
  mintAddress: string,
  maxFreshnessMs = maxExecutionAge,
  refreshStale = true
): Promise<PortfolioQuote | null> {
  const canonical = canonicalMintAddress(mintAddress);
  if (!canonical) return null;

  try {
    const [market, prices] = await Promise.all([
      fetchSolanaTokensMulti([canonical], false).catch(() => null),
      loadDatedPrices([canonical], false, maxFreshnessMs),
    ]);
    const token = market?.tokens.find(item => item.attributes?.address === canonical);
    let price = prices.get(canonical);
    if (refreshStale && (!price || Date.now() - price.timestamp >= maxFreshnessMs)) {
      const fresh = (await loadDatedPrices([canonical], true, maxFreshnessMs)).get(canonical);
      if (fresh && fresh.timestamp >= (price?.timestamp ?? 0)) price = fresh;
    }
    return buildPortfolioQuote(canonical, price, token, market, maxFreshnessMs);
  } catch {
    return null;
  }
}
