import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const FALLBACK_SVG = (ticker: string) => `
<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
  <rect width="96" height="96" rx="48" fill="#101827"/>
  <circle cx="48" cy="48" r="44" fill="none" stroke="#2c74bd" stroke-width="2"/>
  <text x="48" y="54" text-anchor="middle" fill="#75baff"
    font-family="Arial, sans-serif" font-size="22" font-weight="700">
    ${ticker.replace(/[<>&"]/g, '')}
  </text>
</svg>`;

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ ticker: string }> }
) {
  const ticker = (await params).ticker
    .toUpperCase()
    .replace(/[^A-Z0-9.-]/g, '')
    .slice(0, 16);
  // Issuer filenames use an uppercase underlying ticker and a lowercase x.
  const issuerTicker = ticker.endsWith('X') ? `${ticker.slice(0, -1)}x` : ticker;
  if (!ticker) {
    return new NextResponse(FALLBACK_SVG('STOCK'), {
      headers: { 'content-type': 'image/svg+xml' },
    });
  }

  const url = `https://xstocks-metadata.backed.fi/logos/tokens/${encodeURIComponent(issuerTicker)}.png`;
  try {
    const response = await fetch(url, {
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    if (response.ok) {
      const contentType =
        response.headers.get('content-type') || 'image/png';
      const data = await response.arrayBuffer();
      return new NextResponse(data, {
        headers: {
          'content-type': contentType,
          'cache-control': 'public, max-age=3600, stale-while-revalidate=86400',
          'x-logo-source': 'Official xStocks issuer metadata',
        },
      });
    }
  } catch {
    // The SVG fallback below keeps the UI deterministic if issuer metadata is unavailable.
  }

  return new NextResponse(FALLBACK_SVG(ticker), {
    headers: {
      'content-type': 'image/svg+xml',
      'cache-control': 'public, max-age=300',
      'x-logo-source': 'Ticker fallback only',
    },
  });
}
