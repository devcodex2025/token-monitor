import crypto from 'node:crypto';
import { getRawDatabase } from '@/lib/portfolioDb';
import { getPortfolioQuote } from '@/lib/portfolioQuotes';
import {
  executeMarketOrder,
  PortfolioTradingError,
} from '@/lib/portfolioTrading';

export interface OrderProcessorResult {
  processed: number;
  filled: number;
  expired: number;
  cancelled: number;
  rejected: number;
  errors: string[];
}

export async function processPendingPortfolioOrders(
  limit = 100
): Promise<OrderProcessorResult> {
  const db = getRawDatabase();
  const now = Date.now();
  const expiringRows = db.prepare(`
    SELECT portfolio_id AS portfolioId,
      SUM(CAST(reserved_cash_cents AS INTEGER)) AS reservedCash
    FROM demo_portfolio_orders
    WHERE status = 'pending'
      AND expires_at IS NOT NULL
      AND expires_at <= ?
    GROUP BY portfolio_id
  `).all(now) as Array<{ portfolioId: string; reservedCash: number }>;
  for (const row of expiringRows) {
    db.prepare(`
      UPDATE demo_portfolios
      SET reserved_cash_cents =
        CASE
          WHEN CAST(reserved_cash_cents AS INTEGER) <= ? THEN '0'
          ELSE CAST(CAST(reserved_cash_cents AS INTEGER) - ? AS TEXT)
        END,
        updated_at = ?
      WHERE id = ?
    `).run(row.reservedCash, row.reservedCash, now, row.portfolioId);
  }
  const expired = db.prepare(`
    UPDATE demo_portfolio_orders
    SET status = 'expired',
      reserved_cash_cents = '0',
      reserved_quantity_units = '0',
      updated_at = ?
    WHERE status = 'pending'
      AND expires_at IS NOT NULL
      AND expires_at <= ?
  `).run(now, now).changes;

  const rows = db.prepare(`
    SELECT id, portfolio_id AS portfolioId, session_id AS sessionId,
      asset_mint AS assetMint, asset_name AS assetName,
      asset_symbol AS assetSymbol, side, order_type AS orderType,
      quantity_units AS quantityUnits,
      limit_price_cents AS limitPriceCents,
      stop_price_cents AS stopPriceCents,
      reserved_cash_cents AS reservedCashCents,
      reserved_quantity_units AS reservedQuantityUnits,
      idempotency_key AS idempotencyKey
    FROM demo_portfolio_orders
    WHERE status = 'pending'
    ORDER BY created_at ASC
    LIMIT ?
  `).all(limit) as Array<{
    id: string;
    portfolioId: string;
    sessionId: string;
    assetMint: string;
    assetName: string;
    assetSymbol: string;
    side: 'buy' | 'sell';
    orderType: 'limit' | 'stop_loss' | 'take_profit';
    quantityUnits: string;
    limitPriceCents: string | null;
    stopPriceCents: string | null;
    reservedCashCents: string;
    reservedQuantityUnits: string;
    idempotencyKey: string;
  }>;

  let filled = 0;
  let rejected = 0;
  const errors: string[] = [];

  for (const order of rows) {
    try {
      const quote = await getPortfolioQuote(order.assetMint);
      if (!quote || quote.stale) continue;

      const currentPrice = quote.priceUsdCents;
      const buyEffective =
        currentPrice +
        (currentPrice * 20n + 5000n) / 10000n;
      const sellEffective =
        currentPrice -
        (currentPrice * 20n + 5000n) / 10000n;
      let trigger = false;
      if (order.orderType === 'limit') {
        const limitPrice = BigInt(order.limitPriceCents || '0');
        trigger =
          order.side === 'buy'
            ? buyEffective <= limitPrice
            : sellEffective >= limitPrice;
      } else if (order.orderType === 'stop_loss') {
        const stopPrice = BigInt(order.stopPriceCents || '0');
        trigger = sellEffective <= stopPrice;
      } else if (order.orderType === 'take_profit') {
        const takeProfitPrice = BigInt(order.stopPriceCents || '0');
        trigger = sellEffective >= takeProfitPrice;
      }
      if (!trigger) continue;

      const portfolioRow = db.prepare(`
        SELECT user_id AS userId
        FROM demo_portfolios
        WHERE id = ?
      `).get(order.portfolioId) as { userId: string } | undefined;
      if (!portfolioRow) continue;

      const reservedCash = BigInt(order.reservedCashCents);
      const reservedQuantity = BigInt(order.reservedQuantityUnits);
      db.transaction(() => {
        db.prepare(`
          UPDATE demo_portfolio_orders
          SET status = 'partially_filled',
            reserved_cash_cents = '0',
            reserved_quantity_units = '0',
            updated_at = ?
          WHERE id = ?
        `).run(now, order.id);
        if (reservedCash > 0n) {
          db.prepare(`
            UPDATE demo_portfolios
            SET reserved_cash_cents =
              CASE
                WHEN CAST(reserved_cash_cents AS INTEGER) <= ? THEN '0'
                ELSE CAST(CAST(reserved_cash_cents AS INTEGER) - ? AS TEXT)
              END,
              updated_at = ?
            WHERE id = ?
          `).run(
            reservedCash.toString(),
            reservedCash.toString(),
            now,
            order.portfolioId
          );
        }
        if (reservedQuantity > 0n) {
          db.prepare(`
            UPDATE demo_portfolio_orders
            SET reserved_quantity_units = '0',
              updated_at = ?
            WHERE id = ?
          `).run(now, order.id);
        }
      })();

      const result = await executeMarketOrder({
        portfolioId: order.portfolioId,
        userId: portfolioRow.userId,
        side: order.side,
        quantityUnits: BigInt(order.quantityUnits),
        assetMint: order.assetMint,
        idempotencyKey: `pending-${order.idempotencyKey}`,
      });
      const tradeNet = BigInt(result.trade.netValueCents);
      db.transaction(() => {
        db.prepare(`
          UPDATE demo_portfolio_orders
          SET status = 'filled',
            reserved_cash_cents = '0',
            reserved_quantity_units = '0',
            updated_at = ?
          WHERE id = ?
        `).run(now, order.id);
        db.prepare(`
          INSERT INTO demo_portfolio_events (
            id, portfolio_id, session_id, event_type,
            asset_mint, asset_symbol, title, detail, created_at
          ) VALUES (?, ?, ?, 'limit_order_executed', ?, ?, ?, ?, ?)
        `).run(
          crypto.randomUUID(),
          order.portfolioId,
          order.sessionId,
          order.assetMint,
          order.assetSymbol,
          `${order.orderType.replace('_', ' ')} order filled`,
          `Simulated net value ${tradeNet.toString()} cents`,
          now
        );
      })();
      filled += 1;
    } catch (error) {
      rejected += 1;
      const message =
        error instanceof Error ? error.message : 'Pending order execution failed';
      errors.push(`${order.id}: ${message}`);
      db.prepare(`
        UPDATE demo_portfolio_orders
        SET status = 'rejected',
          reserved_cash_cents = '0',
          reserved_quantity_units = '0',
          updated_at = ?,
          rejection_reason = ?
        WHERE id = ?
      `).run(now, message, order.id);
    }
  }

  return {
    processed: rows.length,
    filled,
    expired,
    cancelled: 0,
    rejected,
    errors,
  };
}
