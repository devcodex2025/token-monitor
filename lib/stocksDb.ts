import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import type { TokenizedStock, StockIssuer } from '@/types/tokenizedStocks';

const dataDirectory = path.join(process.cwd(), 'data');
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

  getDb().prepare(`
    INSERT OR REPLACE INTO stock_market_snapshots (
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
    observedAt: asset.lastObservedAt || Date.now(),
    tokenPriceUsd: asset.tokenPriceUsd,
    marketCapUsd: asset.marketCapUsd,
    volume24hUsd: asset.volume24hUsd,
    liquidityUsd: asset.liquidityUsd,
    change1hPct: asset.change1hPct,
    change24hPct: asset.change24hPct,
    change7dPct: asset.change7dPct,
    change30dPct: asset.change7dPct,
    holders: asset.holders,
    source: 'CoinGecko / GeckoTerminal',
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
