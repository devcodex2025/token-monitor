import { NextRequest, NextResponse } from 'next/server';
import { fetchSolanaTokensMulti } from '@/lib/coingecko';
import { canonicalSolanaAddress } from '@/lib/smartMoney';

export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get('mints') ?? '';
  if (!raw || raw.length > 1_350) return NextResponse.json({ error: 'Supply up to 30 token mints' }, { status: 400 });
  const mints = [...new Set(raw.split(','))].sort();
  if (mints.length > 30 || mints.some((mint) => !canonicalSolanaAddress(mint))) {
    return NextResponse.json({ error: 'Supply up to 30 valid Solana token mints' }, { status: 400 });
  }

  try {
    const { tokens } = await fetchSolanaTokensMulti(mints);
    const labels: Record<string, string> = {};
    for (const { attributes } of tokens) {
      const symbol = attributes?.symbol || attributes?.name;
      if (attributes?.address && symbol && mints.includes(attributes.address)) labels[attributes.address] = symbol;
    }
    return NextResponse.json({ labels }, {
      headers: { 'Cache-Control': 'public, max-age=120, s-maxage=300, stale-while-revalidate=600' },
    });
  } catch {
    return NextResponse.json({ error: 'Token metadata is unavailable' }, { status: 502 });
  }
}
