import { PublicKey } from '@solana/web3.js';
import { NextResponse } from 'next/server';
import { readRequestJson, RequestJsonError } from '@/lib/requestJson';
import { loadTrackedPortfolio } from '@/lib/trackedPortfolio';
import { TokenMintAddressError } from '@/lib/walletAudit';

const headers = { 'Cache-Control': 'private, no-store' };

export async function POST(request: Request) {
  try {
    const data = await readRequestJson(request, 512);
    const address = data && typeof data === 'object' && 'wallet' in data && typeof data.wallet === 'string' ? data.wallet.trim() : '';
    let wallet: string;
    try {
      if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) throw new Error();
      wallet = new PublicKey(address).toBase58();
    } catch {
      return NextResponse.json({ error: 'Enter a valid Solana wallet address.' }, { status: 400, headers });
    }
    return NextResponse.json(await loadTrackedPortfolio(wallet), { headers });
  } catch (error) {
    if (error instanceof RequestJsonError) return NextResponse.json({ error: error.message }, { status: error.status, headers });
    if (error instanceof TokenMintAddressError) {
      return NextResponse.json({ error: 'This is a token mint. Enter a wallet address to track its holdings.' }, { status: 422, headers });
    }
    return NextResponse.json({ error: 'Solana balances are temporarily unavailable. Try refreshing.' }, { status: 503, headers });
  }
}
