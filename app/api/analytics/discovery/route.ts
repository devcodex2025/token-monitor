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
    const params = req.nextUrl.searchParams;
    const minParam = Number(params.get('minLiquidity'));
    const maxParam = Number(params.get('maxLiquidity'));
    const refresh = params.get('refresh') === '1';
    const minLiquidityUsd =
      Number.isFinite(minParam) && minParam > 0
        ? minParam
        : DEFAULT_MIN_LIQUIDITY_USD;
    const maxLiquidityUsd =
      Number.isFinite(maxParam) && maxParam > minLiquidityUsd
        ? maxParam
        : DEFAULT_MAX_LIQUIDITY_USD;

    const data = await getAccumulationRadarData({
      minLiquidityUsd,
      maxLiquidityUsd,
      bypassCache: refresh,
    });

    return NextResponse.json(
      {
        ...data,
        coverage: {
          type: 'Solana onchain pool discovery',
          period: 'Recent new/trending pools',
          source: data.meta.dataSource,
          generatedAt: data.meta.generatedAt,
        },
      },
      refresh
        ? { headers: { 'Cache-Control': 'no-store' } }
        : { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=180' } }
    );
  } catch (error) {
    console.error('Error in /api/analytics/discovery:', safeErrorDetails(error));
    if (axios.isAxiosError(error) && error.response) {
      return NextResponse.json(
        {
          error:
            error.response.status === 429
              ? 'CoinGecko/API rate limit reached. Please wait and retry.'
              : `Onchain data provider returned ${error.response.status}.`,
        },
        { status: error.response.status, headers: { ...providerErrorHeaders(error.response.status) } }
      );
    }
    return NextResponse.json(
      { error: 'Failed to load token discovery data' },
      { status: 500 }
    );
  }
}
