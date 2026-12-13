import { NextResponse } from 'next/server';
import { discoverTokenizedStocks } from '@/lib/tokenizedStocks';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const result = await discoverTokenizedStocks();
    const issuerMap = new Map<
      string,
      {
        issuer: (typeof result.assets)[number]['issuer'];
        assets: number;
        activeAssets: number;
        marketCapUsd: number | null;
        volume24hUsd: number | null;
        liquidityUsd: number | null;
        marketCapCount: number;
        volumeCount: number;
        liquidityCount: number;
      }
    >();
    for (const asset of result.assets) {
      const current = issuerMap.get(asset.issuer.slug) || {
        issuer: asset.issuer,
        assets: 0,
        activeAssets: 0,
        marketCapUsd: null,
        volume24hUsd: null,
        liquidityUsd: null,
        marketCapCount: 0,
        volumeCount: 0,
        liquidityCount: 0,
      };
      current.assets += 1;
      if (asset.stale === false) current.activeAssets += 1;
      if (asset.marketCapUsd !== null) {
        current.marketCapCount += 1;
        current.marketCapUsd =
          (current.marketCapUsd || 0) + asset.marketCapUsd;
      }
      if (asset.volume24hUsd !== null) {
        current.volumeCount += 1;
        current.volume24hUsd =
          (current.volume24hUsd || 0) + asset.volume24hUsd;
      }
      if (asset.liquidityUsd !== null) {
        current.liquidityCount += 1;
        current.liquidityUsd =
          (current.liquidityUsd || 0) + asset.liquidityUsd;
      }
      issuerMap.set(asset.issuer.slug, current);
    }

    return NextResponse.json({
      issuers: Array.from(issuerMap.values()),
      checkedAt: result.checkedAt,
      sourceStatus: result.sourceStatus,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Unable to retrieve issuer intelligence',
      },
      { status: 502 }
    );
  }
}
