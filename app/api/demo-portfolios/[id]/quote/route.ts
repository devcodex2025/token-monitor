import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/getAuthenticatedUser';
import { getPortfolioById } from '@/lib/portfolioDb';
import { canonicalMintAddress, getPortfolioQuote } from '@/lib/portfolioQuotes';
import { checkPortfolioAsset } from '@/lib/portfolioAssets';
import { priceUnitsToUsdString } from '@/lib/portfolioAccounting';
import { readRequestJson, RequestJsonError } from '@/lib/requestJson';

export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }
  const { id: portfolioId } = await params;
  const portfolio = await getPortfolioById(portfolioId, user.id);
  if (!portfolio) {
    return NextResponse.json({ error: 'Portfolio not found' }, { status: 404 });
  }
  let body: unknown;
  try {
    body = await readRequestJson(request, 4096);
  } catch (error) {
    if (error instanceof RequestJsonError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
  const mintAddress =
    body && typeof body === 'object' && 'assetMint' in body && typeof body.assetMint === 'string'
      ? body.assetMint.trim() : '';
  if (!canonicalMintAddress(mintAddress)) {
    return NextResponse.json(
      { error: 'Invalid Solana mint address' },
      { status: 400 }
    );
  }
  try {
    const reason = await checkPortfolioAsset(portfolio.portfolioType, mintAddress);
    if (reason) return NextResponse.json({ error: reason }, { status: 400 });
  } catch {
    return NextResponse.json({ error: 'Verified stock registry is unavailable; asset classification cannot be checked' }, { status: 503 });
  }
  const quote = await getPortfolioQuote(mintAddress);
  if (!quote) {
    return NextResponse.json(
      { error: 'Fresh market quote unavailable', stale: true },
      { status: 503 }
    );
  }
  if (quote.stale) {
    return NextResponse.json(
      { error: 'Market quote is stale', stale: true, quoteTimestamp: quote.quoteTimestamp, dataSource: quote.dataSource, freshnessSeconds: quote.freshnessSeconds },
      { status: 503 }
    );
  }
  return NextResponse.json({
    quote: {
      ...quote,
      priceUsdCents: quote.legacyPriceAccurate ? quote.priceUsdCents.toString() : null,
      priceUsdUnits: quote.priceUsdUnits.toString(),
      priceUsd: priceUnitsToUsdString(quote.priceUsdUnits),
      marketCapUsdCents: quote.marketCapUsdCents?.toString() || null,
      volume24hUsdCents: quote.volume24hUsdCents?.toString() || null,
      liquidityUsdCents: quote.liquidityUsdCents?.toString() || null,
    },
  });
}
