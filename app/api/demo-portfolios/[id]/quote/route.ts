import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/getAuthenticatedUser';
import { getPortfolioById } from '@/lib/portfolioDb';
import { canonicalMintAddress, getPortfolioQuote } from '@/lib/portfolioQuotes';
import { discoverTokenizedStocks } from '@/lib/tokenizedStocks';

export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }
  const portfolio = getPortfolioById(params.id, user.id);
  if (!portfolio) {
    return NextResponse.json({ error: 'Portfolio not found' }, { status: 404 });
  }
  const body = await request.json();
  const mintAddress =
    typeof body?.assetMint === 'string' ? body.assetMint.trim() : '';
  if (!canonicalMintAddress(mintAddress)) {
    return NextResponse.json(
      { error: 'Invalid Solana mint address' },
      { status: 400 }
    );
  }
  if (portfolio.portfolioType === 'crypto') {
    const stockRegistry = await discoverTokenizedStocks();
    if (
      stockRegistry.assets.some((asset) => asset.mintAddress === mintAddress)
    ) {
      return NextResponse.json(
        {
          error:
            'Tokenized stock/ETF mint cannot be traded in the crypto demo portfolio',
        },
        { status: 400 }
      );
    }
  } else {
    const stockRegistry = await discoverTokenizedStocks();
    if (!stockRegistry.assets.some((asset) => asset.mintAddress === mintAddress)) {
      return NextResponse.json(
        {
          error:
            'This mint is not currently in the verified tokenized-stock universe',
        },
        { status: 400 }
      );
    }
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
      { error: 'Market quote is stale', stale: true, quote },
      { status: 503 }
    );
  }
  return NextResponse.json({
    quote: {
      ...quote,
      priceUsdCents: quote.priceUsdCents.toString(),
      marketCapUsdCents: quote.marketCapUsdCents?.toString() || null,
      volume24hUsdCents: quote.volume24hUsdCents?.toString() || null,
      liquidityUsdCents: quote.liquidityUsdCents?.toString() || null,
    },
  });
}
