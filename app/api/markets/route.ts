import { marketOverview } from '@/lib/coingecko';
import { unstable_cache } from 'next/cache';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
const publicQuotes = unstable_cache(async () => {
  const quotes = await marketOverview();
  if (!quotes.length) throw new Error('No market quotes returned');
  return quotes;
}, ['public-market-overview-v1'], { revalidate: 60 });

export async function GET() {
  try {
    return NextResponse.json(await publicQuotes(), {
      headers: { 'Cache-Control': 'public, max-age=15, s-maxage=60, stale-while-revalidate=180' },
    });
  } catch {
    // Never expose provider credentials or substitute prices.
  }
  return NextResponse.json({ error: 'Market data unavailable' }, { status: 503 });
}
