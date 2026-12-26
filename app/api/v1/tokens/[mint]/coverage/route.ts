import { NextRequest, NextResponse } from 'next/server';
import { canonicalMintAddress } from '@/lib/portfolioQuotes';
import { summarizeTokenObservations } from '@/lib/observationDb';

export const dynamic = 'force-dynamic';
export async function GET(request: NextRequest, { params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  if (!canonicalMintAddress(mint)) return NextResponse.json({ error: 'Invalid Solana mint' }, { status: 400 });
  const now = Date.now();
  const query = request.nextUrl.searchParams;
  const parse = (key: string, fallback: number) => query.has(key) ? Number(query.get(key)) : fallback;
  const to = parse('to', now);
  const days = parse('days', 1);
  if (!Number.isInteger(days) || days < 1 || days > 365) {
    return NextResponse.json({ error: 'Days must be an integer between 1 and 365' }, { status: 400 });
  }
  const from = parse('from', to - days * 86400_000);
  const maxGapMs = parse('maxGapMs', 2 * 60 * 60 * 1000);
  if (![from, to, maxGapMs].every(Number.isSafeInteger) || from < 0 || from >= to || to > now || to - from > 365 * 86400_000 || maxGapMs < 60_000 || maxGapMs > 86400_000) {
    return NextResponse.json({ error: 'Invalid interval or maximum gap (milliseconds)' }, { status: 400 });
  }
  try {
    const { coverage, summary } = await summarizeTokenObservations(mint, from, to, maxGapMs);
    return NextResponse.json({ apiVersion: '1', coverage, summary, generatedAt: now }, { headers: { 'Cache-Control': 'no-store', 'X-API-Version': '1' } });
  } catch {
    return NextResponse.json({ error: 'Observation storage is unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store', 'X-API-Version': '1' } });
  }
}
