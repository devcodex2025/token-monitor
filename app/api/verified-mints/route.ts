import { unstable_cache } from 'next/cache';
import { discoverTokenizedStocks } from '@/lib/tokenizedStocks';
import { verifiedTokenMints } from '@/lib/verifiedTokenMints';

// Cache only the mint addresses. The full Jupiter directory exceeds the Next data cache limit.
const tokens = unstable_cache(async () => {
  const response = await fetch('https://api.jup.ag/tokens/v2/tag?query=verified', {
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
    headers: process.env.JUPITER_API_KEY ? { 'x-api-key': process.env.JUPITER_API_KEY } : {},
  });
  if (!response.ok) throw new Error('Token directory unavailable');
  return verifiedTokenMints(await response.json());
}, ['verified-jupiter-mints'], { revalidate: 600 });

export async function GET(request: Request) {
  const type = new URL(request.url).searchParams.get('type');
  if (type !== 'crypto' && type !== 'stocks') return new Response(null, { status: 400 });
  try {
    const mints = type === 'crypto' ? await tokens()
      : (await discoverTokenizedStocks()).assets
          .filter(asset => asset.verificationStatus === 'verified')
          .map(asset => asset.mintAddress);
    return Response.json(mints, { headers: { 'Cache-Control': 'public, max-age=120, s-maxage=120' } });
  } catch {
    return new Response(null, { status: 503 });
  }
}
