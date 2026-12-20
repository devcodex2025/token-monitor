import { safeErrorDetails } from '@/lib/safeError';
import { NextRequest, NextResponse } from 'next/server';
import axios from 'axios';
import { validateSolanaAddress } from '@/lib/utils';
import { getHeliusApiKeyFromRequest } from '@/lib/heliusKey';
import {
  DEMO_SOLANA_WALLET_ADDRESS,
  runWalletAudit,
  TokenMintAddressError,
} from '@/lib/walletAudit';
import { WalletSnapshotMap } from '@/types/coingecko';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const useDemo = Boolean(body?.demo);
    const rawAddress = useDemo
      ? DEMO_SOLANA_WALLET_ADDRESS
      : String(body?.walletAddress || '').trim();

    if (!rawAddress) {
      return NextResponse.json(
        { error: 'Wallet address is required' },
        { status: 400 }
      );
    }

    if (!validateSolanaAddress(rawAddress)) {
      return NextResponse.json(
        { error: 'Invalid Solana wallet address' },
        { status: 400 }
      );
    }

    const previousSnapshot: WalletSnapshotMap =
      body?.previousSnapshot && typeof body.previousSnapshot === 'object'
        ? body.previousSnapshot
        : {};

    const offset = body?.offset === undefined ? 0 : Number(body.offset);
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1_000_000) return NextResponse.json({ error: 'Invalid holdings offset' }, { status: 400 });
    const heliusApiKey = getHeliusApiKeyFromRequest(req);
    const bypassCache = Boolean(body?.refresh);

    const result = await runWalletAudit({
      walletAddress: rawAddress,
      isDemo: useDemo,
      previousSnapshot,
      heliusApiKey,
      bypassCache,
      offset,
      includePoolDetails: body?.summaryOnly !== true,
    });

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof TokenMintAddressError) {
      return NextResponse.json(
        {
          error: error.message,
          isTokenMint: true,
          tokenAddress: error.tokenAddress,
        },
        { status: 400 }
      );
    }
    console.error('Error in /api/cg/wallet-audit:', safeErrorDetails(error));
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
          'Failed to audit Solana wallet; check the RPC and CoinGecko provider configuration.',
      },
      { status: 500 }
    );
  }
}
