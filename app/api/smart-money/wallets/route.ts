import { NextRequest, NextResponse } from 'next/server';
import { getHeliusApiKeyFromRequest } from '@/lib/heliusKey';
import { SMART_MONEY_CANDIDATES } from '@/lib/smartMoney';
import { getVerifiedSmartMoneyWallets } from '@/lib/smartMoneyVerification';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const apiKey = getHeliusApiKeyFromRequest(request) || process.env.HELIUS_API_KEY || '';
    const verified = await getVerifiedSmartMoneyWallets(
      apiKey,
      request.nextUrl.searchParams.get('refresh') === 'true'
    );

    return NextResponse.json({
      wallets: verified.wallets,
      candidateCount: SMART_MONEY_CANDIDATES.length,
      excludedCount: verified.excludedCount,
      checkedAt: verified.checkedAt,
      rpcSource: verified.rpcSource,
    });
  } catch (error) {
    console.error(
      'Smart Money seed verification failed:',
      error instanceof Error ? error.message : 'Unknown verification error'
    );
    return NextResponse.json(
      {
        error: error instanceof Error
          ? error.message
          : 'Unable to verify Smart Money seed candidates',
      },
      { status: 502 }
    );
  }
}
