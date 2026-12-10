import { NextRequest, NextResponse } from 'next/server';
import axios from 'axios';
import { validateSolanaAddress } from '@/lib/utils';
import {
  fetchSolanaPoolOhlcvHour,
  fetchSolanaTokenPools,
  resolveCoinGeckoConfig,
} from '@/lib/coingecko';
import { runSingleTokenAudit } from '@/lib/walletAudit';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: { mint: string } }
) {
  const mint = context.params.mint?.trim();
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
    const audit = await runSingleTokenAudit({
      tokenAddress: mint,
      simulatedPositionUsd: 0,
      bypassCache: refresh,
    });
    const pools = await fetchSolanaTokenPools(mint, refresh).catch(() => null);
    const token = audit.tokens[0];
    const primaryPoolAddress = token?.primaryPoolUrl
      ? token.pools[0]?.poolAddress || null
      : token?.pools[0]?.poolAddress || null;

    let ohlcv: Awaited<ReturnType<typeof fetchSolanaPoolOhlcvHour>> | null = null;
    if (primaryPoolAddress) {
      ohlcv = await fetchSolanaPoolOhlcvHour(primaryPoolAddress, 12, 1, refresh).catch(
        () => null
      );
    }

    const config = resolveCoinGeckoConfig();
    const generatedAt = Date.now();
    return NextResponse.json({
      mint,
      token,
      pools: pools?.data || token?.pools || [],
      ohlcv: ohlcv?.data?.attributes?.ohlcv_list || [],
      periods: {
        '1h': token?.netFlow24h ? 'available-in-pool-metrics' : 'unavailable',
        '24h': 'available',
        '7d': 'unavailable',
        '30d': 'unavailable',
      },
      meta: {
        source: config.dataSource,
        generatedAt,
        stale: false,
        coverage: 'Primary pool when available; 12-hour hourly OHLCV',
      },
    });
  } catch (error) {
    console.error(`Error in /api/cg/token-intelligence/${mint}:`, error);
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
