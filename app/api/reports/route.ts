import { NextRequest, NextResponse } from 'next/server';
import { readSignals, signalCounts } from '@/lib/signalHistory';
import { reportCsv, reportParams } from '@/lib/signalReport';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const stage = p.get('stage') ?? 'all';
  const format = p.get('format') ?? 'json';
  const args = reportParams(p.get('id') ?? undefined, p.get('at') ?? undefined);
  if (!args || !['all', 'strict', 'expanded'].includes(stage) || !['csv', 'json'].includes(format)) {
    return NextResponse.json({ error: 'Invalid report parameters.' }, { status: 400, headers });
  }
  try {
    const { asOf, id } = args;
    const rows = await readSignals(asOf, stage, id);
    if (id && !rows.length) return NextResponse.json({ error: 'Signal not found.' }, { status: 404, headers });
    if (format === 'csv') return new Response(reportCsv(rows, asOf), { headers: {
      ...headers, 'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="radar-signals.csv"',
    } });
    return NextResponse.json({ rows, asOf, counts: await signalCounts(asOf) }, { headers });
  } catch {
    return NextResponse.json({ error: 'Signal history storage unavailable.' }, { status: 503, headers });
  }
}
