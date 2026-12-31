import { activityWindow, recentPurchases, stockActivity, type StockActivity } from '@/lib/stockActivity';

export const dynamic = 'force-dynamic';

let cached: { expires: number; items: Promise<StockActivity[]> } | undefined;

export async function GET() {
  const now = Date.now();
  // Share in-flight work even on deployments without a CDN.
  if (!cached || cached.expires <= now) {
    const items = recentPurchases(now - activityWindow).catch(() => [])
      .then(purchases => stockActivity(now, purchases));
    cached = { expires: now + 45_000, items };
  }
  try {
    return Response.json({ items: await cached.items }, {
      headers: { 'Cache-Control': 'public, max-age=0, s-maxage=30, stale-while-revalidate=15' },
    });
  } catch {
    return Response.json({ error: 'Activity unavailable' }, {
      status: 503, headers: { 'Cache-Control': 'no-store' },
    });
  }
}
