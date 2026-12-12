import { PublicKey } from '@solana/web3.js';
import { parseUsdPriceUnits, priceUnitsToCents } from '@/lib/portfolioAccounting';
import {
  fetchSimpleTokenPricesSolanaWithMeta,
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

export async function getPortfolioQuote(
  mintAddress: string,
  maxFreshnessMs = 60_000,
  refreshStale = true
): Promise<PortfolioQuote | null> {
  const canonical = canonicalMintAddress(mintAddress);
  if (!canonical) return null;

  try {
    let [market, simplePrice] = await Promise.all([
      fetchSolanaTokensMulti([canonical], false),
      fetchSimpleTokenPricesSolanaWithMeta([canonical], false),
    ]);
    let token = market.tokens.find(
      (item) => item.attributes?.address === canonical
    );
    const cfg = resolveCoinGeckoConfig();
    let price = simplePrice.prices[canonical]?.usd;
    let timestamp = simplePrice.fetchedAt;
    if (
      (price === undefined || price === null) &&
      token?.attributes?.price_usd
    ) {
      price = Number(token.attributes.price_usd);
      timestamp = market.fetchedAt;
    }
    if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0 || timestamp === null || !Number.isFinite(timestamp)) {
      return null;
    }
    if (refreshStale && Date.now() - timestamp > maxFreshnessMs) {
      // Refresh only stale price data; a failed refresh retains its original stale timestamp.
      if (simplePrice.prices[canonical]?.usd !== undefined) {
        const fresh = await fetchSimpleTokenPricesSolanaWithMeta([canonical], true);
        const candidate = fresh.prices[canonical]?.usd;
        if (typeof candidate === 'number' && Number.isFinite(candidate) && candidate > 0 && fresh.fetchedAt !== null) {
          simplePrice = fresh; price = candidate; timestamp = fresh.fetchedAt;
        }
      } else {
        try {
          const fresh = await fetchSolanaTokensMulti([canonical], true);
          const freshToken = fresh.tokens.find((item) => item.attributes?.address === canonical);
          const candidate = Number(freshToken?.attributes?.price_usd);
          if (freshToken && Number.isFinite(candidate) && candidate > 0 && fresh.fetchedAt !== null) {
            market = fresh; token = freshToken; price = candidate; timestamp = fresh.fetchedAt;
          }
        } catch { /* preserve stale quote for an explicit rejection */ }
      }
    }
    const priceUsdUnits = parseUsdPriceUnits(price);
    if (priceUsdUnits === null || priceUsdUnits <= 0n) return null;
    const priceUsdCents = priceUnitsToCents(priceUsdUnits);
    const legacyPriceAccurate = priceUsdCents > 0n && Math.abs(Number(priceUsdCents) / 100 - price) / price <= 0.01;
    const ageMs = Math.max(0, Date.now() - timestamp);
    const marketCap = parseUsdToCentsForQuote(
      token?.attributes?.market_cap_usd
    );
    const volume = parseUsdToCentsForQuote(
      token?.attributes?.volume_usd?.h24
    );
    const pools = token?.relationships?.top_pools?.data || [];
    let liquidity: bigint | null = null;
    for (const poolRef of pools) {
      const pool = market.includedPools.get(poolRef.id);
      const reserve = parseUsdToCentsForQuote(
        pool?.attributes?.reserve_in_usd
      );
      if (reserve !== null) {
        liquidity =
          liquidity === null
            ? reserve
            : liquidity + reserve;
      }
    }
    const attrs = token?.attributes;
    return {
      mintAddress: canonical,
      name: attrs?.name || canonical.slice(0, 6),
      symbol: attrs?.symbol || canonical.slice(0, 6),
      issuer: null,
      priceUsdCents,
      priceUsdUnits,
      legacyPriceAccurate,
      marketCapUsdCents: marketCap,
      volume24hUsdCents: volume,
      liquidityUsdCents: liquidity,
      dataSource:
        cfg.dataSource === 'geckoterminal-public'
          ? 'GeckoTerminal public API'
          : `CoinGecko ${cfg.dataSource}`,
      quoteTimestamp: timestamp,
      marketTimestamp: market.fetchedAt,
      stale: ageMs > maxFreshnessMs,
      freshnessSeconds: Math.floor(ageMs / 1000),
    };
  } catch {
    return null;
  }
}
