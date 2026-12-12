import { NextRequest, NextResponse } from 'next/server';
import { discoverTokenizedStocks } from '@/lib/tokenizedStocks';
import type { StockOverview } from '@/types/tokenizedStocks';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const period =
      request.nextUrl.searchParams.get('period') || '24H';
    const result = await discoverTokenizedStocks(
      request.nextUrl.searchParams.get('refresh') === 'true'
    );
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    const week = 7 * day;

    const priced = result.assets.filter((asset) =>
      asset.marketCapUsd !== null
    );
    const volumeAssets = result.assets.filter((asset) =>
      asset.volume24hUsd !== null
    );
    const liquidityAssets = result.assets.filter((asset) =>
      asset.liquidityUsd !== null
    );
    const marketCapUsd =
      priced.length === result.assets.length && result.assets.length > 0
        ? priced.reduce((sum, asset) => sum + (asset.marketCapUsd || 0), 0)
        : priced.length > 0
          ? priced.reduce((sum, asset) => sum + (asset.marketCapUsd || 0), 0)
          : null;
    const volume24hUsd =
      volumeAssets.length > 0
        ? volumeAssets.reduce((sum, asset) => sum + (asset.volume24hUsd || 0), 0)
        : null;
    const dexLiquidityUsd =
      liquidityAssets.length > 0
        ? liquidityAssets.reduce((sum, asset) => sum + (asset.liquidityUsd || 0), 0)
        : null;

    const overview: StockOverview = {
      period,
      totals: {
        verifiedStocks: result.assets.filter(
          (asset) => asset.category === 'Tokenized stock'
        ).length,
        verifiedEtfs: result.assets.filter(
          (asset) => asset.category === 'Tokenized ETF'
        ).length,
        activeIssuers: new Set(result.assets.map((asset) => asset.issuer.slug)).size,
        marketCapUsd,
        volume24hUsd,
        dexLiquidityUsd,
        new24h: result.assets.length && result.assets.every((asset) => asset.listingDate !== null)
          ? result.assets.filter((asset) => asset.listingDate !== null && now - asset.listingDate <= day).length : null,
        new7d: result.assets.length && result.assets.every((asset) => asset.listingDate !== null)
          ? result.assets.filter((asset) => asset.listingDate !== null && now - asset.listingDate <= week).length : null,
      },
      coverage: {
        marketCapComplete:
          result.assets.length > 0 && priced.length === result.assets.length,
        volumeComplete:
          result.assets.length > 0 && volumeAssets.length === result.assets.length,
        liquidityComplete:
          result.assets.length > 0 &&
          liquidityAssets.length === result.assets.length,
      },
      assets: result.assets,
      traditionalReferenceStatus: 'unavailable',
      generatedAt: now,
      dataSource:
        'CoinGecko and GeckoTerminal public/onchain APIs; official xStocks registry',
    };

    return NextResponse.json({
      ...overview,
      checkedAt: result.checkedAt,
      sourceStatus: result.sourceStatus,
      coverageLimitations: result.coverageLimitations,
    });
  } catch (error) {
    console.error(
      'Stock overview request failed:',
      error instanceof Error ? error.message : 'Unknown stock discovery error'
    );
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Unable to discover verified tokenized stocks',
      },
      { status: 502 }
    );
  }
}
