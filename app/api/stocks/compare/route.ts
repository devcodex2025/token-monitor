import { NextRequest, NextResponse } from 'next/server';
import { canonicalSolanaAddress } from '@/lib/smartMoney';
import { discoverTokenizedStocks } from '@/lib/tokenizedStocks';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const mints = Array.from(
      new Set(
        (request.nextUrl.searchParams.get('mints') || '')
          .split(',')
          .map((mint) => mint.trim())
          .filter(Boolean)
      )
    ).filter((mint) => canonicalSolanaAddress(mint));
    if (mints.length < 2 || mints.length > 10) {
      return NextResponse.json(
        { error: 'Provide between 2 and 10 valid Solana mint addresses' },
        { status: 400 }
      );
    }
    const result = await discoverTokenizedStocks();
    const assets = mints
      .map((mint) => result.assets.find((asset) => asset.mintAddress === mint))
      .filter((asset): asset is (typeof result.assets)[number] => Boolean(asset));
    if (assets.length !== mints.length) {
      return NextResponse.json(
        { error: 'Every mint must be in the currently verified stock registry' },
        { status: 404 }
      );
    }
    return NextResponse.json({
      assets,
      underlyingTickers: Array.from(new Set(assets.map((asset) => asset.underlyingTicker))),
      coverageLimitations: [
        'Traditional-stock premium/discount is unavailable until a licensed reference feed is configured.',
      ],
      checkedAt: result.checkedAt,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Unable to compare tokenized stocks',
      },
      { status: 502 }
    );
  }
}
