import { safeErrorDetails } from '@/lib/safeError';
import { NextRequest, NextResponse } from 'next/server';
import { providerErrorHeaders } from '@/lib/coingecko';
import axios from 'axios';
import {
  DEFAULT_MAX_LIQUIDITY_USD,
  DEFAULT_MIN_LIQUIDITY_USD,
  getAccumulationRadarData,
} from '@/lib/accumulationRadar';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const searchParams = req.nextUrl.searchParams;
    const minLiquidityParam = Number(searchParams.get('minLiquidity'));
    const maxLiquidityParam = Number(searchParams.get('maxLiquidity'));
    const refresh = searchParams.get('refresh') === '1';

    const minLiquidityUsd =
      Number.isFinite(minLiquidityParam) && minLiquidityParam > 0
        ? minLiquidityParam
        : DEFAULT_MIN_LIQUIDITY_USD;
    const maxLiquidityUsd =
      Number.isFinite(maxLiquidityParam) && maxLiquidityParam > minLiquidityUsd
        ? maxLiquidityParam
        : DEFAULT_MAX_LIQUIDITY_USD;

    const data = await getAccumulationRadarData({
      minLiquidityUsd,
      maxLiquidityUsd,
      bypassCache: refresh,
    });

    return NextResponse.json(
      data,
      refresh
        ? { headers: { 'Cache-Control': 'no-store' } }
        : { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=180' } }
    );
  } catch (error) {
    console.error('Error in /api/cg/early-radar:', safeErrorDetails(error));
    if (axios.isAxiosError(error) && error.response) {
      const status = error.response.status || 502;
      return NextResponse.json(
        {
          error:
            status === 429
              ? 'CoinGecko API rate limit reached. Please wait a moment and try again.'
              : `CoinGecko API error (${status})`,
        },
        { status: error.response.status, headers: { ...providerErrorHeaders(error.response.status) } }
      );
    }
    return NextResponse.json(
      { error: 'Failed to load Early Accumulation Radar data' },
      { status: 500 }
    );
  }
}
