import axios from 'axios';
import { NextRequest, NextResponse } from 'next/server';
import { fetchSolanaTokensMulti } from '@/lib/coingecko';
import { personalOwner, withPersonalCookie } from '@/lib/personalOwner';
import { listStockAlerts, listStockAlertEvents, recordPriceAlertEvents } from '@/lib/stocksDb';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const owner = await personalOwner(request);
  const alerts = (await listStockAlerts(owner.id)).filter((alert) => alert.enabled &&
    alert.mintAddress && (alert.alertType === 'price_above' || alert.alertType === 'price_below'));
  const mints = Array.from(new Set(alerts.map((alert) => alert.mintAddress!)));
  if (!mints.length) return withPersonalCookie(NextResponse.json({ checked: 0, created: 0, unavailable: [], events: await listStockAlertEvents(owner.id) }), owner.newCookie);
  try {
    const market = await fetchSolanaTokensMulti(mints);
    const now = Date.now();
    const observedAt = market.fetchedAt;
    const observations = market.tokens.flatMap((token) => {
      const value = token.attributes?.price_usd;
      const priceUsd = value === null || value === undefined || value === '' ? NaN : Number(value);
      return observedAt !== null && Number.isFinite(priceUsd) && priceUsd > 0
        ? [{ mintAddress: token.attributes.address, priceUsd, observedAt, source: market.dataSource }] : [];
    });
    const available = new Set(observations.filter((quote) => now - quote.observedAt <= 180_000).map((quote) => quote.mintAddress));
    const created = await recordPriceAlertEvents(owner.id, observations, now);
    return withPersonalCookie(NextResponse.json({ checked: available.size, created, unavailable: mints.filter((mint) => !available.has(mint)),
      source: market.dataSource, observedAt, events: await listStockAlertEvents(owner.id) }), owner.newCookie);
  } catch (error) {
    const status = axios.isAxiosError(error) ? error.response?.status : undefined;
    return withPersonalCookie(NextResponse.json({ error: status === 429 ? 'CoinGecko rate limit reached; retry later.' : 'CoinGecko price data unavailable.', checked: 0, events: await listStockAlertEvents(owner.id) }, { status: status === 429 ? 429 : 503 }), owner.newCookie);
  }
}
