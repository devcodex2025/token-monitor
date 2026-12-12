import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const dataDirectory = process.env.TOKEN_MONITOR_DATA_DIR ? path.resolve(process.env.TOKEN_MONITOR_DATA_DIR) : path.join(process.cwd(), 'data');
const databasePath = path.join(dataDirectory, 'demo-portfolios.sqlite');

let database: Database.Database | null = null;

export type PortfolioType = 'stocks' | 'crypto';
export type PortfolioStatus = 'active' | 'reset';
export type OrderSide = 'buy' | 'sell';
export type OrderType = 'market' | 'limit' | 'stop_loss' | 'take_profit';
export type OrderStatus =
  | 'pending'
  | 'partially_filled'
  | 'filled'
  | 'cancelled'
  | 'expired'
  | 'rejected';

export interface DemoPortfolio {
  id: string;
  userId: string;
  portfolioType: PortfolioType;
  sessionId: string;
  initialCapitalCents: string;
  cashBalanceCents: string;
  reservedCashCents: string;
  status: PortfolioStatus;
  createdAt: number;
  updatedAt: number;
}

export interface PortfolioPosition {
  id: string;
  portfolioId: string;
  sessionId: string;
  assetMint: string;
  assetName: string;
  assetSymbol: string;
  assetIssuer: string | null;
  quantityUnits: string;
  averageEntryPriceCents: string;
  averageEntryPriceUnits: string | null;
  costBasisCents: string;
  realizedPnlCents: string;
  firstPurchaseAt: number;
  lastTradeAt: number;
  updatedAt: number;
}

export interface PortfolioTrade {
  id: string;
  portfolioId: string;
  sessionId: string;
  assetMint: string;
  assetName: string;
  assetSymbol: string;
  side: OrderSide;
  orderType: OrderType;
  quantityUnits: string;
  executionPriceCents: string;
  executionPriceUnits: string | null;
  grossValueCents: string;
  tradingFeeCents: string;
  slippageCents: string;
  netValueCents: string;
  realizedPnlCents: string | null;
  dataSource: string;
  quoteTimestamp: number;
  idempotencyKey: string;
  executedAt: number;
}

export interface PortfolioOrder {
  id: string;
  portfolioId: string;
  sessionId: string;
  assetMint: string;
  assetName: string;
  assetSymbol: string;
  side: OrderSide;
  orderType: OrderType;
  quantityUnits: string;
  limitPriceCents: string | null;
  stopPriceCents: string | null;
  limitPriceUnits: string | null;
  stopPriceUnits: string | null;
  reservedCashCents: string;
  reservedQuantityUnits: string;
  status: OrderStatus;
  expiresAt: number | null;
  createdAt: number;
  updatedAt: number;
  idempotencyKey: string;
  rejectionReason: string | null;
}

function getDatabase(): Database.Database {
  if (database) return database;
  fs.mkdirSync(dataDirectory, { recursive: true });
  database = new Database(databasePath);
  database.pragma('journal_mode = WAL');
  database.pragma('foreign_keys = ON');
  database.exec(`
    CREATE TABLE IF NOT EXISTS demo_portfolio_sessions (
      id TEXT PRIMARY KEY,
      portfolio_id TEXT,
      user_id TEXT NOT NULL,
      portfolio_type TEXT NOT NULL,
      initial_capital_cents TEXT NOT NULL,
      starting_at INTEGER NOT NULL,
      ending_at INTEGER,
      status TEXT NOT NULL DEFAULT 'active'
    );
    CREATE TABLE IF NOT EXISTS demo_portfolios (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      portfolio_type TEXT NOT NULL,
      session_id TEXT NOT NULL,
      initial_capital_cents TEXT NOT NULL,
      cash_balance_cents TEXT NOT NULL,
      reserved_cash_cents TEXT NOT NULL DEFAULT '0',
      status TEXT NOT NULL DEFAULT 'active',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      UNIQUE(user_id, portfolio_type)
    );
    CREATE TABLE IF NOT EXISTS demo_portfolio_positions (
      id TEXT PRIMARY KEY,
      portfolio_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      asset_mint TEXT NOT NULL,
      asset_name TEXT NOT NULL,
      asset_symbol TEXT NOT NULL,
      asset_issuer TEXT,
      quantity_units TEXT NOT NULL DEFAULT '0',
      average_entry_price_cents TEXT NOT NULL DEFAULT '0',
      cost_basis_cents TEXT NOT NULL DEFAULT '0',
      realized_pnl_cents TEXT NOT NULL DEFAULT '0',
      first_purchase_at INTEGER,
      last_trade_at INTEGER,
      updated_at INTEGER NOT NULL,
      UNIQUE(portfolio_id, session_id, asset_mint),
      FOREIGN KEY(portfolio_id) REFERENCES demo_portfolios(id)
    );
    CREATE TABLE IF NOT EXISTS demo_portfolio_orders (
      id TEXT PRIMARY KEY,
      portfolio_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      asset_mint TEXT NOT NULL,
      asset_name TEXT NOT NULL,
      asset_symbol TEXT NOT NULL,
      side TEXT NOT NULL,
      order_type TEXT NOT NULL,
      quantity_units TEXT NOT NULL,
      limit_price_cents TEXT,
      stop_price_cents TEXT,
      reserved_cash_cents TEXT NOT NULL DEFAULT '0',
      reserved_quantity_units TEXT NOT NULL DEFAULT '0',
      status TEXT NOT NULL,
      expires_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      idempotency_key TEXT NOT NULL,
      rejection_reason TEXT,
      UNIQUE(portfolio_id, idempotency_key),
      FOREIGN KEY(portfolio_id) REFERENCES demo_portfolios(id)
    );
    CREATE TABLE IF NOT EXISTS demo_portfolio_trades (
      id TEXT PRIMARY KEY,
      portfolio_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      asset_mint TEXT NOT NULL,
      asset_name TEXT NOT NULL,
      asset_symbol TEXT NOT NULL,
      side TEXT NOT NULL,
      order_type TEXT NOT NULL,
      quantity_units TEXT NOT NULL,
      execution_price_cents TEXT NOT NULL,
      gross_value_cents TEXT NOT NULL,
      trading_fee_cents TEXT NOT NULL,
      slippage_cents TEXT NOT NULL,
      net_value_cents TEXT NOT NULL,
      realized_pnl_cents TEXT,
      data_source TEXT NOT NULL,
      quote_timestamp INTEGER NOT NULL,
      idempotency_key TEXT NOT NULL,
      executed_at INTEGER NOT NULL,
      UNIQUE(portfolio_id, idempotency_key),
      FOREIGN KEY(portfolio_id) REFERENCES demo_portfolios(id)
    );
    CREATE TABLE IF NOT EXISTS demo_portfolio_ledger (
      id TEXT PRIMARY KEY,
      portfolio_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      entry_type TEXT NOT NULL,
      asset_mint TEXT,
      debit_cash_cents TEXT NOT NULL DEFAULT '0',
      credit_cash_cents TEXT NOT NULL DEFAULT '0',
      quantity_units TEXT,
      trade_id TEXT,
      memo TEXT,
      created_at INTEGER NOT NULL,
      FOREIGN KEY(portfolio_id) REFERENCES demo_portfolios(id)
    );
    CREATE TABLE IF NOT EXISTS demo_portfolio_snapshots (
      id TEXT PRIMARY KEY,
      portfolio_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      cash_balance_cents TEXT NOT NULL,
      positions_value_cents TEXT NOT NULL,
      portfolio_value_cents TEXT NOT NULL,
      realized_pnl_cents TEXT NOT NULL,
      unrealized_pnl_cents TEXT NOT NULL,
      observed_at INTEGER NOT NULL,
      data_source TEXT NOT NULL,
      FOREIGN KEY(portfolio_id) REFERENCES demo_portfolios(id)
    );
    CREATE TABLE IF NOT EXISTS demo_portfolio_settings (
      portfolio_id TEXT PRIMARY KEY,
      fee_bps TEXT NOT NULL DEFAULT '10',
      slippage_bps TEXT NOT NULL DEFAULT '20',
      accounting_method TEXT NOT NULL DEFAULT 'weighted_average',
      updated_at INTEGER NOT NULL,
      FOREIGN KEY(portfolio_id) REFERENCES demo_portfolios(id)
    );
    CREATE TABLE IF NOT EXISTS demo_portfolio_alerts (
      id TEXT PRIMARY KEY,
      portfolio_id TEXT NOT NULL,
      alert_type TEXT NOT NULL,
      threshold_value TEXT,
      cooldown_minutes INTEGER NOT NULL DEFAULT 60,
      enabled INTEGER NOT NULL DEFAULT 1,
      last_triggered_at INTEGER,
      created_at INTEGER NOT NULL,
      FOREIGN KEY(portfolio_id) REFERENCES demo_portfolios(id)
    );
    CREATE TABLE IF NOT EXISTS demo_portfolio_events (
      id TEXT PRIMARY KEY,
      portfolio_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      asset_mint TEXT,
      asset_symbol TEXT,
      title TEXT NOT NULL,
      detail TEXT,
      created_at INTEGER NOT NULL,
      FOREIGN KEY(portfolio_id) REFERENCES demo_portfolios(id)
    );
    CREATE INDEX IF NOT EXISTS idx_demo_positions_portfolio
      ON demo_portfolio_positions(portfolio_id, session_id);
    CREATE INDEX IF NOT EXISTS idx_demo_orders_status
      ON demo_portfolio_orders(portfolio_id, status, expires_at);
    CREATE INDEX IF NOT EXISTS idx_demo_trades_portfolio
      ON demo_portfolio_trades(portfolio_id, executed_at);
    CREATE INDEX IF NOT EXISTS idx_demo_events_portfolio
      ON demo_portfolio_events(portfolio_id, created_at);
  `);
  // Preserve the legacy cent columns and add exact price fields for existing databases.
  database.transaction(() => {
  for (const [table, column] of [
    ['demo_portfolio_positions', 'average_entry_price_units'],
    ['demo_portfolio_trades', 'execution_price_units'],
    ['demo_portfolio_orders', 'limit_price_units'],
    ['demo_portfolio_orders', 'stop_price_units'],
  ]) {
    const columns = database!.pragma(`table_info(${table})`) as Array<{ name: string }>;
    if (!columns.some((entry) => entry.name === column)) database!.exec(`ALTER TABLE ${table} ADD COLUMN ${column} TEXT`);
  }
  }).immediate();
  return database;
}

export function createOrGetPortfolio(params: {
  userId: string;
  portfolioType: PortfolioType;
  startingCapitalCents: bigint;
}): DemoPortfolio {
  const db = getDatabase();
  const existing = db.prepare(`
    SELECT id, user_id AS userId, portfolio_type AS portfolioType,
      session_id AS sessionId, initial_capital_cents AS initialCapitalCents,
      cash_balance_cents AS cashBalanceCents,
      reserved_cash_cents AS reservedCashCents,
      status, created_at AS createdAt, updated_at AS updatedAt
    FROM demo_portfolios
    WHERE user_id = ? AND portfolio_type = ?
  `).get(params.userId, params.portfolioType) as DemoPortfolio | undefined;
  if (existing) return existing;

  return db.transaction(() => {
    const portfolioId = crypto.randomUUID();
    const sessionId = crypto.randomUUID();
    const now = Date.now();
    const capitalText = params.startingCapitalCents.toString();
    db.prepare(`
      INSERT INTO demo_portfolio_sessions (
        id, portfolio_id, user_id, portfolio_type,
        initial_capital_cents, starting_at, status
      ) VALUES (
        @sessionId, @portfolioId, @userId, @portfolioType,
        @capital, @now, 'active'
      )
    `).run({
      sessionId,
      portfolioId,
      userId: params.userId,
      portfolioType: params.portfolioType,
      capital: capitalText,
      now,
    });
    db.prepare(`
      INSERT INTO demo_portfolios (
        id, user_id, portfolio_type, session_id,
        initial_capital_cents, cash_balance_cents,
        reserved_cash_cents, status, created_at, updated_at
      ) VALUES (
        @portfolioId, @userId, @portfolioType, @sessionId,
        @capital, @capital, '0', 'active', @now, @now
      )
    `).run({
      portfolioId,
      userId: params.userId,
      portfolioType: params.portfolioType,
      sessionId,
      capital: capitalText,
      now,
    });
    db.prepare(`
      INSERT INTO demo_portfolio_settings (
        portfolio_id, fee_bps, slippage_bps,
        accounting_method, updated_at
      ) VALUES (?, '10', '20', 'weighted_average', ?)
    `).run(portfolioId, now);
    db.prepare(`
      INSERT INTO demo_portfolio_ledger (
        id, portfolio_id, session_id, entry_type,
        credit_cash_cents, memo, created_at
      ) VALUES (?, ?, ?, 'initial_funding', ?, 'Virtual starting capital', ?)
    `).run(crypto.randomUUID(), portfolioId, sessionId, capitalText, now);
    db.prepare(`
      INSERT INTO demo_portfolio_events (
        id, portfolio_id, session_id, event_type,
        title, detail, created_at
      ) VALUES (?, ?, ?, 'portfolio_created', 'Demo portfolio created',
        'Virtual USD starting capital initialized', ?)
    `).run(crypto.randomUUID(), portfolioId, sessionId, now);
    return getPortfolioById(portfolioId, params.userId)!;
  })();
}

export function getPortfolioById(
  portfolioId: string,
  userId: string
): DemoPortfolio | null {
  const row = getDatabase().prepare(`
    SELECT id, user_id AS userId, portfolio_type AS portfolioType,
      session_id AS sessionId, initial_capital_cents AS initialCapitalCents,
      cash_balance_cents AS cashBalanceCents,
      reserved_cash_cents AS reservedCashCents,
      status, created_at AS createdAt, updated_at AS updatedAt
    FROM demo_portfolios
    WHERE id = ? AND user_id = ?
  `).get(portfolioId, userId) as DemoPortfolio | undefined;
  return row || null;
}

export function getPortfolioByType(
  userId: string,
  portfolioType: PortfolioType
): DemoPortfolio | null {
  const row = getDatabase().prepare(`
    SELECT id, user_id AS userId, portfolio_type AS portfolioType,
      session_id AS sessionId, initial_capital_cents AS initialCapitalCents,
      cash_balance_cents AS cashBalanceCents,
      reserved_cash_cents AS reservedCashCents,
      status, created_at AS createdAt, updated_at AS updatedAt
    FROM demo_portfolios
    WHERE user_id = ? AND portfolio_type = ?
  `).get(userId, portfolioType) as DemoPortfolio | undefined;
  return row || null;
}

export function listUserPortfolios(userId: string): DemoPortfolio[] {
  return getDatabase().prepare(`
    SELECT id, user_id AS userId, portfolio_type AS portfolioType,
      session_id AS sessionId, initial_capital_cents AS initialCapitalCents,
      cash_balance_cents AS cashBalanceCents,
      reserved_cash_cents AS reservedCashCents,
      status, created_at AS createdAt, updated_at AS updatedAt
    FROM demo_portfolios
    WHERE user_id = ?
    ORDER BY created_at
  `).all(userId) as DemoPortfolio[];
}

export function getRawDatabase(): Database.Database {
  return getDatabase();
}
