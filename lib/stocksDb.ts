import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import type { TokenizedStock, StockIssuer } from '@/types/tokenizedStocks';

const dataDirectory = process.env.TOKEN_MONITOR_DATA_DIR ? path.resolve(process.env.TOKEN_MONITOR_DATA_DIR) : path.join(process.cwd(), 'data');
const databasePath = path.join(dataDirectory, 'stocks.sqlite');

let db: Database.Database | null = null;

function getDb(): Database.Database {
  if (db) return db;
  fs.mkdirSync(dataDirectory, { recursive: true });
  db = new Database(databasePath);
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS stock_issuers (
      slug TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      platform TEXT NOT NULL,
      website TEXT,
      documentation_url TEXT,
      logo_url TEXT,
      backing_model TEXT NOT NULL,
      legal_issuer TEXT,
      custodian TEXT,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS stock_tokens (
      mint_address TEXT PRIMARY KEY,
      coingecko_id TEXT NOT NULL,
      token_ticker TEXT NOT NULL,
      company_name TEXT NOT NULL,
      underlying_ticker TEXT NOT NULL,
      issuer_slug TEXT NOT NULL,
      category TEXT NOT NULL,
      backing_model TEXT NOT NULL,
      verification_status TEXT NOT NULL,
      verification_source TEXT NOT NULL,
      verified_at INTEGER NOT NULL,
      listing_date INTEGER,
      logo_url TEXT,
      official_documentation_url TEXT,
      stale INTEGER NOT NULL DEFAULT 0,
      last_observed_at INTEGER,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (issuer_slug) REFERENCES stock_issuers(slug)
    );
    CREATE TABLE IF NOT EXISTS stock_market_snapshots (
      mint_address TEXT NOT NULL,
      observed_at INTEGER NOT NULL,
      token_price_usd REAL,
      market_cap_usd REAL,
      volume_24h_usd REAL,
      liquidity_usd REAL,
      change_1h_pct REAL,
      change_24h_pct REAL,
      change_7d_pct REAL,
      change_30d_pct REAL,
      holders INTEGER,
      source TEXT NOT NULL,
      PRIMARY KEY (mint_address, observed_at),
      FOREIGN KEY (mint_address) REFERENCES stock_tokens(mint_address)
    );
    CREATE TABLE IF NOT EXISTS stock_watchlists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guest_id TEXT NOT NULL,
      mint_address TEXT NOT NULL,
      name TEXT,
      created_at INTEGER NOT NULL,
      UNIQUE (guest_id, mint_address)
    );
    CREATE TABLE IF NOT EXISTS stock_alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guest_id TEXT NOT NULL,
      mint_address TEXT,
      issuer_slug TEXT,
      alert_type TEXT NOT NULL,
      threshold_value REAL,
      enabled INTEGER NOT NULL DEFAULT 1,
      cooldown_minutes INTEGER NOT NULL DEFAULT 60,
      last_triggered_at INTEGER,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS stock_alert_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      alert_id INTEGER NOT NULL,
      owner_id TEXT NOT NULL,
      mint_address TEXT NOT NULL,
      alert_type TEXT NOT NULL,
      threshold_value REAL NOT NULL,
      observed_price_usd REAL NOT NULL,
      source TEXT NOT NULL,
      observed_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      UNIQUE(alert_id, observed_at)
    );
    CREATE INDEX IF NOT EXISTS stock_alert_events_owner ON stock_alert_events(owner_id, created_at DESC);
  `);
  return db;
}

export function upsertIssuer(issuer: StockIssuer): void {
  getDb().prepare(`
    INSERT INTO stock_issuers (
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

export function upsertStock(asset: TokenizedStock): void {
  upsertIssuer(asset.issuer);
  getDb().prepare(`
    INSERT INTO stock_tokens (
      mint_address, coingecko_id, token_ticker, company_name, underlying_ticker,
      issuer_slug, category, backing_model, verification_status, verification_source,
      verified_at, listing_date, logo_url, official_documentation_url, stale,
      last_observed_at, updated_at
    ) VALUES (
      @mintAddress, @coingeckoId, @tokenTicker, @companyName, @underlyingTicker,
      @issuerSlug, @category, @backingModel, @verificationStatus, @verificationSource,
      @verifiedAt, @listingDate, @logoUrl, @officialDocumentationUrl, @stale,
      @lastObservedAt, @updatedAt
    )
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
      updated_at=excluded.updated_at
  `).run({
    mintAddress: asset.mintAddress,
    coingeckoId: asset.coingeckoId,
    tokenTicker: asset.tokenTicker,
    companyName: asset.companyName,
    underlyingTicker: asset.underlyingTicker,
    issuerSlug: asset.issuer.slug,
    category: asset.category,
    backingModel: asset.backingModel,
    verificationStatus: asset.verificationStatus,
    verificationSource: asset.verificationSource,
    verifiedAt: asset.verifiedAt,
    listingDate: asset.listingDate,
    logoUrl: asset.logoUrl,
    officialDocumentationUrl: asset.officialDocumentationUrl,
    stale: asset.stale ? 1 : 0,
    lastObservedAt: asset.lastObservedAt,
    updatedAt: Date.now(),
  });

  if (asset.lastObservedAt === null || asset.stale || !asset.marketSource) return;
  getDb().prepare(`
    INSERT OR IGNORE INTO stock_market_snapshots (
      mint_address, observed_at, token_price_usd, market_cap_usd,
      volume_24h_usd, liquidity_usd, change_1h_pct, change_24h_pct,
      change_7d_pct, change_30d_pct, holders, source
    ) VALUES (
      @mintAddress, @observedAt, @tokenPriceUsd, @marketCapUsd,
      @volume24hUsd, @liquidityUsd, @change1hPct, @change24hPct,
      @change7dPct, @change30dPct, @holders, @source
    )
  `).run({
    mintAddress: asset.mintAddress,
    observedAt: asset.lastObservedAt,
    tokenPriceUsd: asset.tokenPriceUsd,
    marketCapUsd: asset.marketCapUsd,
    volume24hUsd: asset.volume24hUsd,
    liquidityUsd: asset.liquidityUsd,
    change1hPct: asset.change1hPct,
    change24hPct: asset.change24hPct,
    change7dPct: asset.change7dPct,
    change30dPct: asset.change30dPct,
    holders: asset.holders,
    source: asset.marketSource,
  });
}

export function listStockMints(): string[] {
  const rows = getDb().prepare(`
    SELECT mint_address FROM stock_tokens
    WHERE verification_status = 'verified'
    ORDER BY company_name
  `).all() as Array<{ mint_address: string }>;
  return rows.map((row) => row.mint_address);
}

export function addStockWatchlistItem(
  guestId: string,
  mintAddress: string,
  name: string | null
): boolean {
  const result = getDb().prepare(`
    INSERT OR IGNORE INTO stock_watchlists (
      guest_id, mint_address, name, created_at
    ) VALUES (@guestId, @mintAddress, @name, @createdAt)
  `).run({
    guestId,
    mintAddress,
    name,
    createdAt: Date.now(),
  });
  return result.changes === 1;
}

export function removeStockWatchlistItem(
  guestId: string,
  mintAddress: string
): boolean {
  const result = getDb().prepare(`
    DELETE FROM stock_watchlists
    WHERE guest_id = @guestId AND mint_address = @mintAddress
  `).run({ guestId, mintAddress });
  return result.changes === 1;
}

export function listStockWatchlistItems(guestId: string): Array<{
  mintAddress: string;
  name: string | null;
  createdAt: number;
}> {
  return getDb().prepare(`
    SELECT mint_address AS mintAddress, name, created_at AS createdAt
    FROM stock_watchlists
    WHERE guest_id = @guestId
    ORDER BY created_at DESC
  `).all({ guestId }) as Array<{
    mintAddress: string;
    name: string | null;
    createdAt: number;
  }>;
}

export function createStockAlert(params: {
  guestId: string;
  mintAddress: string | null;
  issuerSlug: string | null;
  alertType: string;
  thresholdValue: number | null;
  cooldownMinutes: number;
}): number {
  const result = getDb().prepare(`
    INSERT INTO stock_alerts (
      guest_id, mint_address, issuer_slug, alert_type, threshold_value,
      enabled, cooldown_minutes, created_at
    ) VALUES (
      @guestId, @mintAddress, @issuerSlug, @alertType, @thresholdValue,
      1, @cooldownMinutes, @createdAt
    )
  `).run({
    ...params,
    createdAt: Date.now(),
  });
  return Number(result.lastInsertRowid);
}

export function listStockAlerts(guestId: string): Array<{
  id: number;
  mintAddress: string | null;
  issuerSlug: string | null;
  alertType: string;
  thresholdValue: number | null;
  enabled: number;
  cooldownMinutes: number;
  lastTriggeredAt: number | null;
  createdAt: number;
}> {
  return getDb().prepare(`
    SELECT id, mint_address AS mintAddress, issuer_slug AS issuerSlug,
      alert_type AS alertType, threshold_value AS thresholdValue,
      enabled, cooldown_minutes AS cooldownMinutes,
      last_triggered_at AS lastTriggeredAt, created_at AS createdAt
    FROM stock_alerts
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
export function mergeGuestStockData(guestId: string, userId: string): void {
  const db = getDb();
  db.transaction(() => {
    db.prepare(`INSERT OR IGNORE INTO stock_watchlists (guest_id, mint_address, name, created_at)
      SELECT ?, mint_address, name, created_at FROM stock_watchlists WHERE guest_id = ?`).run(userId, guestId);
    db.prepare(`DELETE FROM stock_watchlists WHERE guest_id = ?`).run(guestId);
    db.prepare(`UPDATE stock_alert_events SET owner_id = ? WHERE owner_id = ?`).run(userId, guestId);
    db.prepare(`UPDATE stock_alerts SET guest_id = ? WHERE guest_id = ?`).run(userId, guestId);
  })();
}


export interface PriceAlertObservation {
  mintAddress: string;
  priceUsd: number;
  observedAt: number;
  source: string;
}

/** Record a new matching observation at most once and enforce each rule's cooldown. */
export function recordPriceAlertEvents(ownerId: string, observations: PriceAlertObservation[], now = Date.now()): number {
  const db = getDb();
  return db.transaction(() => {
    const alerts = listStockAlerts(ownerId);
    const latest = new Map(observations.map((observation) => [observation.mintAddress, observation]));
    const insert = db.prepare(`INSERT OR IGNORE INTO stock_alert_events
      (alert_id, owner_id, mint_address, alert_type, threshold_value, observed_price_usd, source, observed_at, created_at)
      VALUES (@alertId, @ownerId, @mintAddress, @alertType, @thresholdValue, @priceUsd, @source, @observedAt, @createdAt)`);
    const update = db.prepare(`UPDATE stock_alerts SET last_triggered_at = ? WHERE id = ? AND guest_id = ?`);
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
      const result = insert.run({ alertId: alert.id, ownerId, mintAddress: alert.mintAddress, alertType: alert.alertType,
        thresholdValue: alert.thresholdValue, priceUsd: quote.priceUsd, source: quote.source,
        observedAt: quote.observedAt, createdAt: now });
      if (result.changes) { update.run(now, alert.id, ownerId); created++; }
    }
    return created;
  }).immediate();
}

export function listStockAlertEvents(ownerId: string) {
  return getDb().prepare(`SELECT id, alert_id AS alertId, mint_address AS mintAddress,
    alert_type AS alertType, threshold_value AS thresholdValue, observed_price_usd AS observedPriceUsd,
    source, observed_at AS observedAt, created_at AS createdAt
    FROM stock_alert_events WHERE owner_id = ? ORDER BY created_at DESC, id DESC LIMIT 100`).all(ownerId);
}

export function deleteStockAlert(ownerId: string, id: number): boolean {
  return getDb().prepare('DELETE FROM stock_alerts WHERE id = ? AND guest_id = ?').run(id, ownerId).changes > 0;
}

/** Internal worker batch, ordered by rule ID for bounded round-robin processing. */
export function listPriceAlertBatch(afterId: number, limit = 300): Array<{ id: number; ownerId: string; mintAddress: string }> {
  return getDb().prepare(`SELECT id, guest_id AS ownerId, mint_address AS mintAddress FROM stock_alerts
    WHERE id > ? AND enabled = 1 AND mint_address IS NOT NULL AND alert_type IN ('price_above', 'price_below')
    ORDER BY id ASC LIMIT ?`).all(afterId, Math.max(1, Math.min(300, limit))) as Array<{ id: number; ownerId: string; mintAddress: string }>;
}
