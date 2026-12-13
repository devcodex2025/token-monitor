import { safeErrorDetails } from '@/lib/safeError';
import { NextRequest, NextResponse } from 'next/server';
import axios from 'axios';
import { getAccumulationRadarData } from '@/lib/accumulationRadar';
import { detectMarketEvents } from '@/lib/marketEvents';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const result = await getAccumulationRadarData({
      bypassCache: request.nextUrl.searchParams.get('refresh') === '1',
    });
    const observedAt = result.meta.generatedAt;

    return NextResponse.json(
      {
        apiVersion: '1',
        data: detectMarketEvents(result.candidates, observedAt),
        meta: {
          generatedAt: observedAt,
          dataSource: result.meta.dataSource,
          scannedPools: result.meta.scannedPools,
          evaluatedPools: result.meta.evaluatedPools,
        },
        coverage: {
          type: 'Current Solana new/trending pool sample',
          historical: false,
        },
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120',
          'X-API-Version': '1',
        },
      }
    );
  } catch (error) {
    console.error('Error in /api/v1/analytics/events:', safeErrorDetails(error));
    if (axios.isAxiosError(error) && error.response) {
      return NextResponse.json(
        {
          error:
            error.response.status === 429
              ? 'CoinGecko/API rate limit reached. Please wait and retry.'
              : `Onchain data provider returned ${error.response.status}.`,
        },
        { status: error.response.status, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    return NextResponse.json(
      { error: 'Failed to load market events.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
