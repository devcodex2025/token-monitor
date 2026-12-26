import sharp from 'sharp';
import { NextRequest } from 'next/server';
import { readSignals } from '@/lib/signalHistory';
import { label, points, reportParams, usd, utc } from '@/lib/signalReport';

export const dynamic = 'force-dynamic';
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const args = reportParams(id, req.nextUrl.searchParams.get('at') ?? undefined);
  if (!args) return new Response('Invalid request', { status: 400 });
  const rows = await readSignals(args.asOf, 'all', args.id).catch(() => null);
  if (!rows) return new Response('Storage unavailable', { status: 503 });
  const row = rows[0];
  if (!row) return new Response('Signal not found', { status: 404 });
  const samples = points(row, args.asOf);
  const escape = (s: string) => s.replace(/[\x00-\x1f]/g, '').replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const max = Math.max(0.01, ...samples.map(p => Math.abs(p.change ?? 0)));
  const bars = samples.map(({ hours, change, text }, i) => {
    const height = change === null ? 0 : Math.max(2, 56 * Math.abs(change) / max);
    const down = change !== null && change < 0;
    return `<g transform="translate(${145 + i * 180},368)" text-anchor="middle" font-size="19">
      <rect x="-42" y="${down ? 0 : -height}" width="84" height="${height}" fill="${down ? '#f88999' : '#48e1b0'}"/>
      <text y="89" fill="#aabbd0">${label(hours)}</text><text y="120">${text}</text></g>`;
  }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" font-family="sans-serif" fill="#edf2fa">
    <rect width="1200" height="630" fill="#0a0e14"/>
    <text x="55" y="65" font-size="26" fill="#48e1b0">TOKEN MONITOR / SOLANA · ${row.stage.toUpperCase()} · ${row.score}/100</text>
    <text x="55" y="144" font-size="54" font-weight="bold">${escape(row.symbol.slice(0,12))} · ${usd(row.price_usd)}</text>
    <text x="55" y="194" font-size="28" fill="#aabbd0">${row.mint}</text>
    <text x="55" y="257" font-size="30">24h volume ${usd(row.volume_24h_usd)} · Pool reserve ${usd(row.reserve_usd)}</text>
    <path d="M55 368H1145" stroke="#354354"/>${bars}
    <text x="55" y="556" font-size="22" fill="#aabbd0">${escape(row.source)} · Entry ${utc(row.observed_at)} · As of ${utc(args.asOf)}</text>
    <text x="55" y="593" font-size="20" fill="#aabbd0">Sampled price change from entry · ${escape(row.rules)}</text>
  </svg>`;
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  return new Response(new Uint8Array(png), { headers: { 'Content-Type':'image/png', 'Cache-Control':'no-store' } });
}
