import { NextRequest, NextResponse } from 'next/server';
import { canonicalSolanaAddress } from '@/lib/smartMoney';
import { discoverTokenizedStocks, getStockByMint } from '@/lib/tokenizedStocks';
import { getVerifiedSmartMoneyWallets } from '@/lib/smartMoneyVerification';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ mint: string }> }
) {
  const { mint } = await params;
  if (!canonicalSolanaAddress(mint)) {
    return NextResponse.json({ error: 'Invalid Solana mint address' }, { status: 400 });
  }

  try {
    const stockResult = await discoverTokenizedStocks();
    const asset = getStockByMint(stockResult.assets, mint);
    if (!asset) {
      return NextResponse.json(
        { error: 'Mint is not in the currently verified stock registry' },
        { status: 404 }
      );
    }
    const heliusApiKey =
      process.env.HELIUS_API_KEY ||
      '';
    const verified = await getVerifiedSmartMoneyWallets(heliusApiKey);
    return NextResponse.json({
      mintAddress: mint,
      trackedWalletCount: verified.wallets.length,
      currentHolders: null,
      recentPurchases: null,
      recentSales: null,
      netInflow: null,
      netOutflow: null,
      accumulatingWalletCount: null,
      status: 'unavailable',
      reason:
        'Wallet holdings and purchase/sale attribution require confirmed token-specific balance changes for each tracked wallet; no fabricated activity is reported.',
      trackedWalletAddresses: verified.wallets.map((wallet) => wallet.address),
      sourceStatus: 'Validated public-label KOL addresses and verified token mint',
      checkedAt: Date.now(),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Unable to retrieve Smart Money integration data',
      },
      { status: 502 }
    );
  }
}
