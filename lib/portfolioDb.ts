import { postgres } from '@/lib/postgres';
import crypto from 'node:crypto';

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

function getDatabase() { return postgres; }

export async function createOrGetPortfolio(params: {
  userId: string;
  portfolioType: PortfolioType;
  startingCapitalCents: bigint;
}): Promise<DemoPortfolio> {
  const db = getDatabase();
  const existing = await getPortfolioByType(params.userId, params.portfolioType);
  if (existing) return existing;

  return await db.transaction(async () => {
    const portfolioId = crypto.randomUUID();
    const sessionId = crypto.randomUUID();
    const now = Date.now();
    const capitalText = params.startingCapitalCents.toString();
    await db.prepare(`
      INSERT INTO token_monitor.demo_portfolio_sessions (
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
    await db.prepare(`
      INSERT INTO token_monitor.demo_portfolios (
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
    await db.prepare(`
      INSERT INTO token_monitor.demo_portfolio_settings (
        portfolio_id, fee_bps, slippage_bps,
        accounting_method, updated_at
      ) VALUES (?, '10', '20', 'weighted_average', ?)
    `).run(portfolioId, now);
    await db.prepare(`
      INSERT INTO token_monitor.demo_portfolio_ledger (
        id, portfolio_id, session_id, entry_type,
        credit_cash_cents, memo, created_at
      ) VALUES (?, ?, ?, 'initial_funding', ?, 'Virtual starting capital', ?)
    `).run(crypto.randomUUID(), portfolioId, sessionId, capitalText, now);
    await db.prepare(`
      INSERT INTO token_monitor.demo_portfolio_events (
        id, portfolio_id, session_id, event_type,
        title, detail, created_at
      ) VALUES (?, ?, ?, 'portfolio_created', 'Demo portfolio created',
        'Virtual USD starting capital initialized', ?)
    `).run(crypto.randomUUID(), portfolioId, sessionId, now);
    return (await getPortfolioById(portfolioId, params.userId))!;
  }).catch(async (error: unknown) => {
    // A concurrent first request may have won the user/type constraint.
    // Wait for rollback before reading the winner in a new snapshot.
    if ((error as { code?: string }).code === '23505') {
      const winner = await getPortfolioByType(params.userId, params.portfolioType);
      if (winner) return winner;
    }
    throw error;
  });
}

export async function getPortfolioById(
  portfolioId: string,
  userId: string
): Promise<DemoPortfolio | null> {
  const row = await getDatabase().prepare(`
    SELECT id, user_id AS "userId", portfolio_type AS "portfolioType",
      session_id AS "sessionId", initial_capital_cents AS "initialCapitalCents",
      cash_balance_cents AS "cashBalanceCents",
      reserved_cash_cents AS "reservedCashCents",
      status, created_at AS "createdAt", updated_at AS "updatedAt"
    FROM token_monitor.demo_portfolios
    WHERE id = ? AND user_id = ?
  `).get(portfolioId, userId) as DemoPortfolio | undefined;
  return row || null;
}

export async function getPortfolioByType(
  userId: string,
  portfolioType: PortfolioType
): Promise<DemoPortfolio | null> {
  const row = await getDatabase().prepare(`
    SELECT id, user_id AS "userId", portfolio_type AS "portfolioType",
      session_id AS "sessionId", initial_capital_cents AS "initialCapitalCents",
      cash_balance_cents AS "cashBalanceCents",
      reserved_cash_cents AS "reservedCashCents",
      status, created_at AS "createdAt", updated_at AS "updatedAt"
    FROM token_monitor.demo_portfolios
    WHERE user_id = ? AND portfolio_type = ?
  `).get(userId, portfolioType) as DemoPortfolio | undefined;
  return row || null;
}

export async function listUserPortfolios(userId: string): Promise<DemoPortfolio[]> {
  return await getDatabase().prepare(`
    SELECT id, user_id AS "userId", portfolio_type AS "portfolioType",
      session_id AS "sessionId", initial_capital_cents AS "initialCapitalCents",
      cash_balance_cents AS "cashBalanceCents",
      reserved_cash_cents AS "reservedCashCents",
      status, created_at AS "createdAt", updated_at AS "updatedAt"
    FROM token_monitor.demo_portfolios
    WHERE user_id = ?
    ORDER BY created_at
  `).all(userId) as DemoPortfolio[];
}


export async function listPortfolioPositions(portfolioId: string): Promise<PortfolioPosition[]> {
  return await getDatabase().prepare(`
    SELECT id, portfolio_id AS "portfolioId", session_id AS "sessionId",
      asset_mint AS "assetMint", asset_name AS "assetName", asset_symbol AS "assetSymbol",
      asset_issuer AS "assetIssuer", quantity_units AS "quantityUnits",
      average_entry_price_cents AS "averageEntryPriceCents",
      average_entry_price_units AS "averageEntryPriceUnits",
      cost_basis_cents AS "costBasisCents", realized_pnl_cents AS "realizedPnlCents",
      first_purchase_at AS "firstPurchaseAt", last_trade_at AS "lastTradeAt",
      updated_at AS "updatedAt"
    FROM token_monitor.demo_portfolio_positions
    WHERE portfolio_id = ?
    ORDER BY last_trade_at DESC
  `).all(portfolioId) as PortfolioPosition[];
}

export async function listPortfolioSnapshots(portfolioId: string, limit = 2): Promise<Array<{
  portfolioValueCents: string;
  cashBalanceCents: string;
  positionsValueCents: string;
  observedAt: number;
}>> {
  return await getDatabase().prepare(`
    SELECT portfolio_value_cents AS "portfolioValueCents",
      cash_balance_cents AS "cashBalanceCents",
      positions_value_cents AS "positionsValueCents",
      observed_at AS "observedAt"
    FROM token_monitor.demo_portfolio_snapshots
    WHERE portfolio_id = ?
    ORDER BY observed_at DESC
    LIMIT ?
  `).all(portfolioId, limit) as Array<{
    portfolioValueCents: string;
    cashBalanceCents: string;
    positionsValueCents: string;
    observedAt: number;
  }>;
}

export function getRawDatabase() {
  return getDatabase();
}
