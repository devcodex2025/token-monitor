import { fetchSolanaTokensMulti } from '@/lib/coingecko';
import { listPriceAlertBatch, recordPriceAlertEvents } from '@/lib/stocksDb';

let cursor = 0;
/** Bounded batched evaluation; no external notifications are sent. */
export async function runPriceAlertCycle(): Promise<{ rules: number; created: number }> {
  let batch = await listPriceAlertBatch(cursor);
  if (!batch.length && cursor !== 0) { cursor = 0; batch = await listPriceAlertBatch(cursor); }
  if (!batch.length) return { rules: 0, created: 0 };
  const mints = Array.from(new Set(batch.map((entry) => entry.mintAddress)));
  const market = await fetchSolanaTokensMulti(mints);
  if (market.fetchedAt === null) return { rules: batch.length, created: 0 };
  const observedAt = market.fetchedAt;
  const observations = market.tokens.flatMap((token) => {
    const value = token.attributes?.price_usd;
    const priceUsd = value === null || value === undefined || value === '' ? NaN : Number(value);
    return Number.isFinite(priceUsd) && priceUsd > 0 ? [{ mintAddress: token.attributes.address, priceUsd, observedAt, source: market.dataSource }] : [];
  });
  let created = 0;
  for (const owner of new Set(batch.map((entry) => entry.ownerId))) created += await recordPriceAlertEvents(owner, observations);
  cursor = batch[batch.length - 1].id;
  return { rules: batch.length, created };
}
