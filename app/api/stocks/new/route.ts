import { NextRequest, NextResponse } from 'next/server';
import { discoverTokenizedStocks } from '@/lib/tokenizedStocks';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const period = request.nextUrl.searchParams.get('period') || 'all';
    if (!['all', 'today', '7d', '30d'].includes(period)) return NextResponse.json({ error: 'Invalid listing period' }, { status: 400 });
    const issuer = request.nextUrl.searchParams.get('issuer');
    const result = await discoverTokenizedStocks();
    let assets = result.assets.filter((asset) =>
      !issuer || asset.issuer.slug === issuer
    );

    if (period !== 'all') {
      const now = Date.now();
      const duration =
        period === 'today'
          ? 24 * 60 * 60 * 1000
          : period === '7d'
            ? 7 * 24 * 60 * 60 * 1000
            : period === '30d'
              ? 30 * 24 * 60 * 60 * 1000
              : null;
      if (duration) {
        assets = assets.filter(
          (asset) =>
            asset.listingDate !== null &&
            now - asset.listingDate <= duration
        );
      }
    }

    return NextResponse.json({
      data: assets,
      coverageLimitations: [
        'Listing dates are N/A because no verified first-trading/issuance provider is configured.',
        'Initial observed price and first-liquidity dates are unavailable.',
      ],
      checkedAt: result.checkedAt,
      sourceStatus: result.sourceStatus,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Unable to retrieve new listings',
      },
      { status: 502 }
    );
  }
}
