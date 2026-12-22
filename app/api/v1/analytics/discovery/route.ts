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

const API_HEADERS = {
  'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120',
  'X-API-Version': '1',
};

const ERROR_HEADERS = {
  'Cache-Control': 'no-store',
  'X-API-Version': '1',
};

function parseLiquidityParam(
  value: string | null,
  fallback: number
): number | null {
  if (value === null) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const minLiquidityUsd = parseLiquidityParam(
    params.get('minLiquidity'),
    DEFAULT_MIN_LIQUIDITY_USD
  );
  const maxLiquidityUsd = parseLiquidityParam(
    params.get('maxLiquidity'),
    DEFAULT_MAX_LIQUIDITY_USD
  );

  if (minLiquidityUsd === null || maxLiquidityUsd === null) {
    return NextResponse.json(
      { error: 'minLiquidity and maxLiquidity must be positive finite numbers.' },
      { status: 400, headers: ERROR_HEADERS }
    );
  }
  if (maxLiquidityUsd <= minLiquidityUsd) {
    return NextResponse.json(
      { error: 'maxLiquidity must be greater than minLiquidity.' },
      { status: 400, headers: ERROR_HEADERS }
    );
  }

  try {
    const result = await getAccumulationRadarData({
      minLiquidityUsd,
      maxLiquidityUsd,
      bypassCache: params.get('refresh') === '1',
    });

    return NextResponse.json(
      {
        apiVersion: '1',
        data: {
          signals: result.signals,
          candidates: result.candidates,
        },
        meta: result.meta,
        coverage: {
          type: 'Solana onchain pool discovery',
          period: 'Recent new/trending pools',
          source: result.meta.dataSource,
          generatedAt: result.meta.generatedAt,
        },
      },
      { headers: params.get('refresh') === '1' ? ERROR_HEADERS : API_HEADERS }
    );
  } catch (error) {
    console.error('Error in /api/v1/analytics/discovery:', safeErrorDetails(error));
    if (axios.isAxiosError(error) && error.response) {
      return NextResponse.json(
        {
          error:
            error.response.status === 429
              ? 'CoinGecko/API rate limit reached. Please wait and retry.'
              : `Onchain data provider returned ${error.response.status}.`,
        },
        { status: error.response.status, headers: { ...ERROR_HEADERS, ...providerErrorHeaders(error.response.status) } }
      );
    }

    return NextResponse.json(
      { error: 'Failed to load public discovery data.' },
      { status: 500, headers: ERROR_HEADERS }
    );
  }
}
