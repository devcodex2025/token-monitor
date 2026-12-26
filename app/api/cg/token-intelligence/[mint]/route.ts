import { candleCoverage } from '@/lib/candleCoverage';
import { safeErrorDetails } from '@/lib/safeError';
import { NextRequest, NextResponse } from 'next/server';
import axios from 'axios';
import { validateSolanaAddress } from '@/lib/utils';
import {
  fetchSolanaPoolOhlcvHour,
  fetchSolanaPoolOhlcvDay,
  fetchSolanaTokenPools,
  resolveCoinGeckoConfig,
} from '@/lib/coingecko';
import { runSingleTokenAudit } from '@/lib/walletAudit';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ mint: string }> }
) {
  const mint = (await context.params).mint?.trim();
  if (!mint) {
    return NextResponse.json({ error: 'Token mint is required' }, { status: 400 });
  }
  if (!validateSolanaAddress(mint)) {
    return NextResponse.json(
      { error: 'Invalid Solana token mint address' },
      { status: 400 }
    );
  }

  try {
    const refresh = req.nextUrl.searchParams.get('refresh') === '1';
    const requestedPeriod = req.nextUrl.searchParams.get('period') || '12h';
    if (!['12h', '7d', '30d'].includes(requestedPeriod)) {
      return NextResponse.json(
        { error: 'period must be one of: 12h, 7d, 30d.' },
        { status: 400 }
      );
    }

    const audit = await runSingleTokenAudit({
      tokenAddress: mint,
      simulatedPositionUsd: 0,
      bypassCache: refresh,
    });
    // runSingleTokenAudit already populated the pool cache when refresh=true; avoid a duplicate network call.
    const pools = await fetchSolanaTokenPools(mint, false).catch(() => null);
    const token = audit.tokens[0];
    const primaryPoolAddress = token?.pools[0]?.poolAddress || null;

    let ohlcv: Awaited<ReturnType<typeof fetchSolanaPoolOhlcvHour>> | null = null;
    if (primaryPoolAddress) {
      if (requestedPeriod === '12h') {
        ohlcv = await fetchSolanaPoolOhlcvHour(
          primaryPoolAddress,
          12,
          1,
          refresh,
          mint
        ).catch(() => null);
      } else {
        ohlcv = await fetchSolanaPoolOhlcvDay(
          primaryPoolAddress,
          requestedPeriod === '7d' ? 7 : 30,
          1,
          refresh,
          mint
        ).catch(() => null);
      }
    }
    const rows = ohlcv?.data?.attributes?.ohlcv_list;
    const { candles: ohlcvCandles, coverage: ohlcvCoverage } = candleCoverage(
      Array.isArray(rows) ? rows : [], requestedPeriod, Date.now()
    );

    const config = resolveCoinGeckoConfig();
    const generatedAt = Date.now();
    return NextResponse.json({
      mint,
      token,
      pools: pools?.data || token?.pools || [],
      ohlcv: ohlcvCandles,
      ohlcvCoverage,
      selectedPeriod: requestedPeriod,
      periods: {
        '12h': requestedPeriod === '12h'
          ? ohlcvCandles.length > 0 ? 'available' : 'unavailable'
          : 'not-requested',
        '7d': requestedPeriod === '7d'
          ? ohlcvCandles.length > 0 ? 'available' : 'unavailable'
          : 'not-requested',
        '30d': requestedPeriod === '30d'
          ? ohlcvCandles.length > 0 ? 'available' : 'unavailable'
          : 'not-requested',
      },
      meta: {
        source: config.dataSource,
        generatedAt,
        ohlcvFetchedAt: ohlcv?.fetchedAt ?? null,
        tokenFetchedAt: audit.meta.marketFetchedAt ?? null,
        poolFetchedAt: audit.meta.poolFetchedAt ?? null,
        simplePriceFetchedAt: audit.meta.simplePriceFetchedAt ?? null,
        stale: false,
        coverage:
          requestedPeriod === '12h'
            ? 'Primary pool when available; 12 hourly OHLCV candles requested'
            : `Primary pool when available; ${requestedPeriod} daily OHLCV candles requested`,
      },
    });
  } catch (error) {
    console.error(`Error in /api/cg/token-intelligence/${mint}:`, safeErrorDetails(error));
    if (axios.isAxiosError(error) && error.response) {
      return NextResponse.json(
        {
          error:
            error.response.status === 429
              ? 'CoinGecko/API rate limit reached. Please wait and retry.'
              : `Onchain data provider returned ${error.response.status}.`,
        },
        { status: error.response.status }
      );
    }
    return NextResponse.json(
      { error: 'Failed to load token intelligence data' },
      { status: 500 }
    );
  }
}
