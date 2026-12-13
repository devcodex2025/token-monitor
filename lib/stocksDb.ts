import { stockSlots, PlanLimit } from './entitlements';
import { postgres } from '@/lib/postgres';
import type { TokenizedStock, StockIssuer } from '@/types/tokenizedStocks';

function getDb() { return postgres; }

export async function upsertIssuer(issuer: StockIssuer): Promise<void> {
  await getDb().prepare(`
    INSERT INTO token_monitor.stock_issuers (
      slug, name, platform, website, documentation_url, logo_url,
      backing_model, legal_issuer, custodian, updated_at
    ) VALUES (
      @slug, @name, @platform, @website, @documentationUrl, @logoUrl,
      @backingModel, @legalIssuer, @custodian, @updatedAt
    )
    ON CONFLICT(slug) DO UPDATE SET
      name=excluded.name,
      platform=excluded.platform,
      website=excluded.website,
      documentation_url=excluded.documentation_url,
      logo_url=excluded.logo_url,
      backing_model=excluded.backing_model,
      legal_issuer=excluded.legal_issuer,
      custodian=excluded.custodian,
      updated_at=excluded.updated_at
  `).run({
    ...issuer,
    updatedAt: Date.now(),
  });
}

export async function upsertStocks(assets: TokenizedStock[]): Promise<void> {
  if (!assets.length) return;
  const stocks = [...new Map(assets.map(asset => [asset.mintAddress, asset])).values()];
  await postgres.transaction(async () => {
    for (const issuer of new Map(stocks.map(asset => [asset.issuer.slug, asset.issuer])).values()) {
      await upsertIssuer(issuer);
    }
    await postgres.prepare(`
      INSERT INTO token_monitor.stock_tokens (
      mint_address, coingecko_id, token_ticker, company_name, underlying_ticker,
      issuer_slug, category, backing_model, verification_status, verification_source,
      verified_at, listing_date, logo_url, official_documentation_url, stale,
      last_observed_at, updated_at
    ) SELECT mint_address, coingecko_id, token_ticker, company_name, underlying_ticker, issuer_slug, category, backing_model, verification_status, verification_source, verified_at, listing_date, logo_url, official_documentation_url, stale, last_observed_at, updated_at
    FROM jsonb_populate_recordset(NULL::token_monitor.stock_tokens, ?::jsonb)
    ON CONFLICT(mint_address) DO UPDATE SET
      coingecko_id=excluded.coingecko_id,
      token_ticker=excluded.token_ticker,
      company_name=excluded.company_name,
      underlying_ticker=excluded.underlying_ticker,
      issuer_slug=excluded.issuer_slug,
      category=excluded.category,
      backing_model=excluded.backing_model,
      verification_status=excluded.verification_status,
      verification_source=excluded.verification_source,
      verified_at=excluded.verified_at,
      listing_date=excluded.listing_date,
      logo_url=excluded.logo_url,
      official_documentation_url=excluded.official_documentation_url,
      stale=excluded.stale,
      last_observed_at=excluded.last_observed_at,
      updated_at=excluded.updated_at`).run(JSON.stringify(stocks.map(asset => ({
      mint_address: asset.mintAddress,
      coingecko_id: asset.coingeckoId,
      token_ticker: asset.tokenTicker,
      company_name: asset.companyName,
      underlying_ticker: asset.underlyingTicker,
      issuer_slug: asset.issuer.slug,
      category: asset.category,
      backing_model: asset.backingModel,
      verification_status: asset.verificationStatus,
      verification_source: asset.verificationSource,
      verified_at: asset.verifiedAt,
      listing_date: asset.listingDate,
      logo_url: asset.logoUrl,
      official_documentation_url: asset.officialDocumentationUrl,
      stale: asset.stale ? 1 : 0,
      last_observed_at: asset.lastObservedAt,
      updated_at: Date.now(),
    }))));
    await postgres.prepare(`
      INSERT INTO token_monitor.stock_market_snapshots (
      mint_address, observed_at, token_price_usd, market_cap_usd,
      volume_24h_usd, liquidity_usd, change_1h_pct, change_24h_pct,
      change_7d_pct, change_30d_pct, holders, source
    ) SELECT mint_address, observed_at, token_price_usd, market_cap_usd, volume_24h_usd, liquidity_usd, change_1h_pct, change_24h_pct, change_7d_pct, change_30d_pct, holders, source
    FROM jsonb_populate_recordset(NULL::token_monitor.stock_market_snapshots, ?::jsonb)
    ON CONFLICT DO NOTHING`).run(JSON.stringify(stocks.filter(asset => !asset.stale && asset.lastObservedAt !== null && asset.marketSource).map(asset => ({
      mint_address: asset.mintAddress,
      observed_at: asset.lastObservedAt,
      token_price_usd: asset.tokenPriceUsd,
      market_cap_usd: asset.marketCapUsd,
      volume_24h_usd: asset.volume24hUsd,
      liquidity_usd: asset.liquidityUsd,
      change_1h_pct: asset.change1hPct,
      change_24h_pct: asset.change24hPct,
      change_7d_pct: asset.change7dPct,
      change_30d_pct: asset.change30dPct,
      holders: asset.holders,
      source: asset.marketSource,
    }))));
  });
}

export async function listStockMints(): Promise<string[]> {
  const rows = await getDb().prepare(`
    SELECT mint_address FROM token_monitor.stock_tokens
    WHERE verification_status = 'verified'
    ORDER BY company_name
  `).all() as Array<{ mint_address: string }>;
  return rows.map((row) => row.mint_address);
}

export async function addStockWatchlistItem(
  guestId: string,
  mintAddress: string,
  name: string | null
): Promise<boolean> {
  return postgres.transaction(async () => {
    const { remaining, plan } = await stockSlots(guestId);
    if (!remaining) {
      if (await postgres.prepare('SELECT 1 FROM token_monitor.stock_watchlists WHERE guest_id = ? AND mint_address = ?').get(guestId, mintAddress)) return false;
      throw new PlanLimit(`${plan.name} allows ${plan.limit} watched stocks. Remove an asset or change plans.`);
    }
    const result = await getDb().prepare(`
    INSERT INTO token_monitor.stock_watchlists (
      guest_id, mint_address, name, created_at
    ) VALUES (@guestId, @mintAddress, @name, @createdAt) ON CONFLICT DO NOTHING`).run({
    guestId,
    mintAddress,
    name,
    createdAt: Date.now(),
  });
    return result.changes === 1;
  });
}

export async function removeStockWatchlistItem(
  guestId: string,
  mintAddress: string
): Promise<boolean> {
  const result = await getDb().prepare(`
    DELETE FROM token_monitor.stock_watchlists
    WHERE guest_id = @guestId AND mint_address = @mintAddress
  `).run({ guestId, mintAddress });
  return result.changes === 1;
}

export async function listStockWatchlistItems(guestId: string): Promise<Array<{
  mintAddress: string;
  name: string | null;
  createdAt: number;
}>> {
  return await getDb().prepare(`
    SELECT mint_address AS "mintAddress", name, created_at AS "createdAt"
    FROM token_monitor.stock_watchlists
    WHERE guest_id = @guestId
    ORDER BY created_at DESC
  `).all({ guestId }) as Array<{
    mintAddress: string;
    name: string | null;
    createdAt: number;
  }>;
}

export async function createStockAlert(params: {
  guestId: string;
  mintAddress: string | null;
  issuerSlug: string | null;
  alertType: string;
  thresholdValue: number | null;
  cooldownMinutes: number;
}): Promise<number> {
  const result = await getDb().prepare(`
    INSERT INTO token_monitor.stock_alerts (
      guest_id, mint_address, issuer_slug, alert_type, threshold_value,
      enabled, cooldown_minutes, created_at
    ) VALUES (
      @guestId, @mintAddress, @issuerSlug, @alertType, @thresholdValue,
      1, @cooldownMinutes, @createdAt
    ) RETURNING id
  `).get({
    ...params,
    createdAt: Date.now(),
  });
  return (result as { id: number }).id;
}

export async function listStockAlerts(guestId: string): Promise<Array<{
  id: number;
  mintAddress: string | null;
  issuerSlug: string | null;
  alertType: string;
  thresholdValue: number | null;
  enabled: number;
  cooldownMinutes: number;
  lastTriggeredAt: number | null;
  createdAt: number;
}>> {
  return await getDb().prepare(`
    SELECT id, mint_address AS "mintAddress", issuer_slug AS "issuerSlug",
      alert_type AS "alertType", threshold_value AS "thresholdValue",
      enabled, cooldown_minutes AS "cooldownMinutes",
      last_triggered_at AS "lastTriggeredAt", created_at AS "createdAt"
    FROM token_monitor.stock_alerts
    WHERE guest_id = @guestId
    ORDER BY created_at DESC
  `).all({ guestId }) as Array<{
    id: number;
    mintAddress: string | null;
    issuerSlug: string | null;
    alertType: string;
    thresholdValue: number | null;
    enabled: number;
    cooldownMinutes: number;
    lastTriggeredAt: number | null;
    createdAt: number;
  }>;
}

/** Transfer the current browser's private guest records on sign-in. */
export async function mergeGuestStockData(guestId: string, userId: string): Promise<void> {
  const db = getDb();
  await db.transaction(async () => {
    const { remaining } = await stockSlots(userId);
    await db.prepare(`INSERT INTO token_monitor.stock_watchlists (guest_id, mint_address, name, created_at)
      SELECT ?, mint_address, name, created_at FROM token_monitor.stock_watchlists g WHERE guest_id = ?
      AND NOT EXISTS (SELECT 1 FROM token_monitor.stock_watchlists u WHERE u.guest_id = ? AND u.mint_address = g.mint_address)
      ORDER BY created_at LIMIT ? ON CONFLICT DO NOTHING`).run(userId, guestId, userId, remaining);
    await db.prepare(`DELETE FROM token_monitor.stock_watchlists g WHERE guest_id = ?
      AND EXISTS (SELECT 1 FROM token_monitor.stock_watchlists u WHERE u.guest_id = ? AND u.mint_address = g.mint_address)`).run(guestId,userId);
    await db.prepare(`UPDATE token_monitor.stock_alert_events SET owner_id = ? WHERE owner_id = ?`).run(userId, guestId);
    await db.prepare(`UPDATE token_monitor.stock_alerts SET guest_id = ? WHERE guest_id = ?`).run(userId, guestId);
  });
}

export interface PriceAlertObservation {
  mintAddress: string;
  priceUsd: number;
  observedAt: number;
  source: string;
}

/** Record a new matching observation at most once and enforce each rule's cooldown. */
export async function recordPriceAlertEvents(ownerId: string, observations: PriceAlertObservation[], now = Date.now()): Promise<number> {
  const db = getDb();
  return await db.transaction(async () => {
    const alerts = await listStockAlerts(ownerId);
    const latest = new Map(observations.map((observation) => [observation.mintAddress, observation]));
    const insert = db.prepare(`INSERT INTO token_monitor.stock_alert_events
      (alert_id, owner_id, mint_address, alert_type, threshold_value, observed_price_usd, source, observed_at, created_at)
      VALUES (@alertId, @ownerId, @mintAddress, @alertType, @thresholdValue, @priceUsd, @source, @observedAt, @createdAt) ON CONFLICT DO NOTHING`);
    const update = db.prepare(`UPDATE token_monitor.stock_alerts SET last_triggered_at = ? WHERE id = ? AND guest_id = ?`);
    let created = 0;
    for (const alert of alerts) {
      if (!alert.enabled || !alert.mintAddress || alert.thresholdValue === null ||
          !['price_above', 'price_below'].includes(alert.alertType)) continue;
      const quote = latest.get(alert.mintAddress);
      if (!quote || !Number.isFinite(quote.priceUsd) || quote.priceUsd <= 0 ||
          !Number.isFinite(quote.observedAt) || quote.observedAt > now || now - quote.observedAt > 180_000) continue;
      if (alert.lastTriggeredAt !== null && now - alert.lastTriggeredAt < alert.cooldownMinutes * 60_000) continue;
      const hit = alert.alertType === 'price_above' ? quote.priceUsd >= alert.thresholdValue : quote.priceUsd <= alert.thresholdValue;
      if (!hit) continue;
      const result = await insert.run({ alertId: alert.id, ownerId, mintAddress: alert.mintAddress, alertType: alert.alertType,
        thresholdValue: alert.thresholdValue, priceUsd: quote.priceUsd, source: quote.source,
        observedAt: quote.observedAt, createdAt: now });
      if (result.changes) { await update.run(now, alert.id, ownerId); created++; }
    }
    return created;
  });
}

export async function listStockAlertEvents(ownerId: string) {
  return await getDb().prepare(`SELECT id, alert_id AS "alertId", mint_address AS "mintAddress",
    alert_type AS "alertType", threshold_value AS "thresholdValue", observed_price_usd AS "observedPriceUsd",
    source, observed_at AS "observedAt", created_at AS "createdAt"
    FROM token_monitor.stock_alert_events WHERE owner_id = ? ORDER BY created_at DESC, id DESC LIMIT 100`).all(ownerId);
}

export async function deleteStockAlert(ownerId: string, id: number): Promise<boolean> {
  return (await getDb().prepare('DELETE FROM token_monitor.stock_alerts WHERE id = ? AND guest_id = ?').run(id, ownerId)).changes > 0;
}

/** Internal worker batch, ordered by rule ID for bounded round-robin processing. */
export async function listPriceAlertBatch(afterId: number, limit = 300): Promise<Array<{ id: number; ownerId: string; mintAddress: string }>> {
  return await getDb().prepare(`SELECT id, guest_id AS "ownerId", mint_address AS "mintAddress" FROM token_monitor.stock_alerts
    WHERE id > ? AND enabled = 1 AND mint_address IS NOT NULL AND alert_type IN ('price_above', 'price_below')
    ORDER BY id ASC LIMIT ?`).all(afterId, Math.max(1, Math.min(300, limit))) as Array<{ id: number; ownerId: string; mintAddress: string }>;
}
