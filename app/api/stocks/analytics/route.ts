import { NextResponse } from 'next/server';
import { discoverTokenizedStocks } from '@/lib/tokenizedStocks';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const result = await discoverTokenizedStocks();
    const byChange = (field: 'change24hPct' | 'change7dPct' | 'change30dPct') =>
      result.assets
        .filter((asset) => asset[field] !== null)
        .sort((a, b) => (b[field] as number) - (a[field] as number));
    const gainers = byChange('change24hPct').slice(0, 10);
    const losers = [...gainers].sort((a, b) => {
      const av = a.change24hPct;
      const bv = b.change24hPct;
      if (av === null) return 1;
      if (bv === null) return -1;
      return av - bv;
    }).slice(0, 10);
    const traded = result.assets
      .filter((asset) => asset.volume24hUsd !== null)
      .sort((a, b) => (b.volume24hUsd || 0) - (a.volume24hUsd || 0));
    const largest = result.assets
      .filter((asset) => asset.marketCapUsd !== null)
      .sort((a, b) => (b.marketCapUsd || 0) - (a.marketCapUsd || 0));
    const liquid = result.assets
      .filter((asset) => asset.liquidityUsd !== null)
      .sort((a, b) => (b.liquidityUsd || 0) - (a.liquidityUsd || 0));

    return NextResponse.json({
      topGainers: gainers,
      topLosers: losers,
      mostTraded: traded.slice(0, 10),
      largestByMarketCap: largest.slice(0, 10),
      mostLiquid: liquid.slice(0, 10),
      issuerMarketShare: [],
      sectorDistribution: [],
      coverageLimitations: [
        'Heatmap, historical issuance trends, premium/discount ranking and traditional-market closure activity require additional verified feeds.',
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
            : 'Unable to retrieve stock analytics',
      },
      { status: 502 }
    );
  }
}
