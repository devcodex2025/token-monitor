import { PublicKey } from '@solana/web3.js';
import {
  fetchSimpleTokenPricesSolana,
  fetchSolanaTokensMulti,
  resolveCoinGeckoConfig,
} from '@/lib/coingecko';

export interface PortfolioQuote {
  mintAddress: string;
  name: string;
  symbol: string;
  issuer: string | null;
  priceUsdCents: bigint;
  marketCapUsdCents: bigint | null;
  volume24hUsdCents: bigint | null;
  liquidityUsdCents: bigint | null;
  dataSource: string;
  quoteTimestamp: number;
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
  maxFreshnessMs = 60_000
): Promise<PortfolioQuote | null> {
  const canonical = canonicalMintAddress(mintAddress);
  if (!canonical) return null;

  try {
    const [market, simplePrice] = await Promise.all([
      fetchSolanaTokensMulti([canonical], false),
      fetchSimpleTokenPricesSolana([canonical], false),
    ]);
    const token = market.tokens.find(
      (item) => item.attributes?.address === canonical
    );
    const cfg = resolveCoinGeckoConfig();
    let price = simplePrice[canonical]?.usd;
    if (
      (price === undefined || price === null) &&
      token?.attributes?.price_usd
    ) {
      price = Number(token.attributes.price_usd);
    }
    if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) {
      return null;
    }
    const timestamp = Date.now();
    const marketCap = parseUsdToCentsForQuote(
      token?.attributes?.fdv_usd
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
      priceUsdCents: BigInt(Math.round(price * 100)),
      marketCapUsdCents: marketCap,
      volume24hUsdCents: volume,
      liquidityUsdCents: liquidity,
      dataSource:
        cfg.dataSource === 'geckoterminal-public'
          ? 'GeckoTerminal public API'
          : `CoinGecko ${cfg.dataSource}`,
      quoteTimestamp: timestamp,
      stale: Date.now() - timestamp > maxFreshnessMs,
      freshnessSeconds: 0,
    };
  } catch {
    return null;
  }
}
