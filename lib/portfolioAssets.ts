import { discoverTokenizedStocks } from '@/lib/tokenizedStocks';
import type { PortfolioType } from '@/lib/portfolioDb';
import { canonicalMintAddress } from '@/lib/portfolioQuotes';

export async function checkPortfolioAsset(type: PortfolioType, mint: string): Promise<string | null> {
  if (!canonicalMintAddress(mint)) return 'Invalid Solana mint address';
  const registry = await discoverTokenizedStocks();
  const isVerifiedStock = registry.assets.some((asset) => asset.mintAddress === mint);
  if (type === 'stocks' && !isVerifiedStock) return 'This mint is not currently in the verified tokenized-stock universe';
  if (type === 'crypto' && isVerifiedStock) return 'Tokenized stock/ETF mint cannot be traded in the crypto demo portfolio';
  return null;
}
