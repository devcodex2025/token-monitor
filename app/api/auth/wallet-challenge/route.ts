import { NextRequest, NextResponse } from 'next/server';
import { PublicKey } from '@solana/web3.js';
import { createWalletNonce } from '@/lib/authDb';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const address =
      typeof body?.address === 'string' ? body.address.trim() : '';
    if (!address) {
      return NextResponse.json(
        { error: 'Wallet address is required' },
        { status: 400 }
      );
    }
    let publicKey: PublicKey;
    try {
      publicKey = new PublicKey(address);
    } catch {
      return NextResponse.json(
        { error: 'Invalid Solana wallet address' },
        { status: 400 }
      );
    }
    if (publicKey.toBase58() !== address) {
      return NextResponse.json(
        { error: 'Wallet address must use its canonical Base58 form' },
        { status: 400 }
      );
    }
    const challenge = await createWalletNonce(address);
    return NextResponse.json({
      nonce: challenge.nonce,
      message: challenge.message,
      expiresAt: challenge.expiresAt,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Unable to create wallet challenge',
      },
      { status: 400 }
    );
  }
}
