import { safeErrorDetails } from '@/lib/safeError';
import { NextRequest, NextResponse } from 'next/server';
import axios from 'axios';
import { validateSolanaAddress } from '@/lib/utils';
import { runSingleTokenAudit } from '@/lib/walletAudit';
import { WalletSnapshotMap } from '@/types/coingecko';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const tokenAddress = String(body?.tokenAddress || '').trim();
    const simulatedPositionUsd = Number(body?.simulatedPositionUsd ?? 500);

    if (!tokenAddress) {
      return NextResponse.json(
        { error: 'Token mint address is required' },
        { status: 400 }
      );
    }

    if (!validateSolanaAddress(tokenAddress)) {
      return NextResponse.json(
        { error: 'Invalid Solana token mint address' },
        { status: 400 }
      );
    }

    if (
      !Number.isFinite(simulatedPositionUsd) ||
      simulatedPositionUsd < 0 ||
      simulatedPositionUsd > 10_000_000
    ) {
      return NextResponse.json(
        { error: 'Test trade size must be between $0 and $10,000,000' },
        { status: 400 }
      );
    }
    const previousSnapshot: WalletSnapshotMap =
      body?.previousSnapshot && typeof body.previousSnapshot === 'object'
        ? body.previousSnapshot
        : {};
    const bypassCache = Boolean(body?.refresh);

    const result = await runSingleTokenAudit({
      tokenAddress,
      simulatedPositionUsd:
        Number.isFinite(simulatedPositionUsd) && simulatedPositionUsd >= 0
          ? simulatedPositionUsd
          : 500,
      previousSnapshot,
      bypassCache,
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error('Error in /api/cg/token-audit:', safeErrorDetails(error));
    if (axios.isAxiosError(error) && error.response) {
      const status = error.response.status || 502;
      return NextResponse.json(
        {
          error:
            status === 429
              ? 'CoinGecko API rate limit reached. Please wait a moment and try again.'
              : `CoinGecko API error (${status})`,
        },
        { status }
      );
    }
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Failed to audit Solana token',
      },
      { status: 500 }
    );
  }
}
