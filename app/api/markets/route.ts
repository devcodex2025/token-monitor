import { marketOverview } from '@/lib/coingecko';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    const quotes = await marketOverview();
    if (quotes.length) return NextResponse.json(quotes, {
      headers: { 'Cache-Control': 'public, s-maxage=60' },
    });
  } catch {
    // Never expose provider credentials or substitute prices.
  }
  return NextResponse.json({ error: 'Market data unavailable' }, { status: 503 });
}
