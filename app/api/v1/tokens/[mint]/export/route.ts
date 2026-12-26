import { safeErrorDetails } from '@/lib/safeError';
import { NextRequest, NextResponse } from 'next/server';
import axios from 'axios';
import { validateSolanaAddress } from '@/lib/utils';
import { runSingleTokenAudit } from '@/lib/walletAudit';
import { buildTokenSnapshotCsv } from '@/lib/tokenExport';

export const dynamic = 'force-dynamic';

const SUCCESS_HEADERS = {
  'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120',
  'X-API-Version': '1',
};

const ERROR_HEADERS = {
  'Cache-Control': 'no-store',
  'X-API-Version': '1',
};

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ mint: string }> }
) {
  const mint = (await context.params).mint?.trim();
  if (!mint || !validateSolanaAddress(mint)) {
    return NextResponse.json(
      { error: 'Invalid Solana token mint address.' },
      { status: 400, headers: ERROR_HEADERS }
    );
  }

  const format = request.nextUrl.searchParams.get('format') || 'csv';
  if (format !== 'csv' && format !== 'json') {
    return NextResponse.json(
      { error: 'format must be csv or json.' },
      { status: 400, headers: ERROR_HEADERS }
    );
  }

  try {
    const audit = await runSingleTokenAudit({
      tokenAddress: mint,
      simulatedPositionUsd: 0,
    });
    const token = audit.tokens[0];
    if (!token) {
      return NextResponse.json(
        { error: 'Token data is unavailable for export.' },
        { status: 404, headers: ERROR_HEADERS }
      );
    }

    const generatedAt = Date.now();
    const dataSource = audit.meta.dataSource;
    const times = {
      tokenFetchedAt: audit.meta.marketFetchedAt ?? null,
      poolFetchedAt: audit.meta.poolFetchedAt ?? null,
      simplePriceFetchedAt: audit.meta.simplePriceFetchedAt ?? null,
    };
    if (format === 'json') {
      return NextResponse.json(
        {
          apiVersion: '1',
          data: { token },
          meta: { dataSource, generatedAt, ...times, coverage: 'Current provider snapshot' },
        },
        { headers: SUCCESS_HEADERS }
      );
    }

    return new NextResponse(buildTokenSnapshotCsv(token, dataSource, generatedAt, times), {
      headers: {
        ...SUCCESS_HEADERS,
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${mint}-snapshot.csv"`,
      },
    });
  } catch (error) {
    console.error(`Error exporting token snapshot ${mint}:`, safeErrorDetails(error));
    if (axios.isAxiosError(error) && error.response) {
      return NextResponse.json(
        {
          error:
            error.response.status === 429
              ? 'CoinGecko/API rate limit reached. Please wait and retry.'
              : `Onchain data provider returned ${error.response.status}.`,
        },
        { status: error.response.status, headers: ERROR_HEADERS }
      );
    }
    return NextResponse.json(
      { error: 'Failed to export token snapshot.' },
      { status: 500, headers: ERROR_HEADERS }
    );
  }
}
