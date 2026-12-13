import { getRawDatabase } from '@/lib/portfolioDb';
import { getPortfolioQuote } from '@/lib/portfolioQuotes';
import { PRICE_UNITS_PER_CENT } from '@/lib/portfolioAccounting';
import { executeMarketOrder, PortfolioTradingError } from '@/lib/portfolioTrading';

export interface OrderProcessorResult {
  processed: number;
  filled: number;
  expired: number;
  cancelled: number;
  rejected: number;
  errors: string[];
}

/** The worker may process all users; interactive requests pass their own userId. */
export async function processPendingPortfolioOrders(limit = 100, userId: string | null = null): Promise<OrderProcessorResult> {
  const db = getRawDatabase();
  const now = Date.now();
  const scope = `(?::text IS NULL OR portfolio_id IN (SELECT id FROM token_monitor.demo_portfolios WHERE user_id = ?))`;
  const expired = await db.transaction(async () => {
    const rows = await db.prepare(`SELECT id, portfolio_id AS "portfolioId", reserved_cash_cents AS "reservedCash"
      FROM token_monitor.demo_portfolio_orders WHERE status = 'pending' AND expires_at IS NOT NULL AND expires_at <= ? AND ${scope}`)
      .all(now, userId, userId) as Array<{ id: string; portfolioId: string; reservedCash: string }>;
    for (const row of rows) {
      const updated = await db.prepare(`UPDATE token_monitor.demo_portfolio_orders SET status = 'expired', reserved_cash_cents = '0',
        reserved_quantity_units = '0', updated_at = ? WHERE id = ? AND status = 'pending'`).run(now, row.id);
      if (!updated.changes) continue;
      if (BigInt(row.reservedCash) > 0n) await db.prepare(`UPDATE token_monitor.demo_portfolios SET reserved_cash_cents = CAST(GREATEST(0, CAST(reserved_cash_cents AS BIGINT) - ?) AS TEXT), updated_at = ? WHERE id = ?`)
        .run(row.reservedCash, now, row.portfolioId);
    }
    return rows.length;
  });

  // Rotate the batch before fetching quotes, including when quotes are unavailable.
  // Otherwise a page of untriggered orders permanently blocks newer orders.
  const rows = await db.transaction(async () => {
    const batch = await db.prepare(`SELECT id, portfolio_id AS "portfolioId", session_id AS "sessionId", asset_mint AS "assetMint",
    side, order_type AS "orderType", quantity_units AS "quantityUnits", limit_price_cents AS "limitPriceCents",
    stop_price_cents AS "stopPriceCents", limit_price_units AS "limitPriceUnits", stop_price_units AS "stopPriceUnits", idempotency_key AS "idempotencyKey"
    FROM token_monitor.demo_portfolio_orders WHERE status = 'pending' AND ${scope} ORDER BY COALESCE(NULLIF(check_sequence, 0), created_at), created_at, id LIMIT ?`)
    .all(userId, userId, Math.max(1, Math.min(500, limit))) as Array<{
      id: string; portfolioId: string; sessionId: string; assetMint: string; side: 'buy' | 'sell';
      orderType: 'limit' | 'stop_loss' | 'take_profit'; quantityUnits: string; limitPriceCents: string | null;
      stopPriceCents: string | null; limitPriceUnits: string | null; stopPriceUnits: string | null; idempotencyKey: string;
    }>;
    const { next } = await db.prepare(`SELECT COALESCE(MAX(check_sequence), 0) + 1 AS next
      FROM token_monitor.demo_portfolio_orders WHERE status = 'pending'`).get() as { next: number };
    const advance = db.prepare('UPDATE token_monitor.demo_portfolio_orders SET check_sequence = ? WHERE id = ?');
    for (const order of batch) await advance.run(Math.max(now + 1, next), order.id);
    return batch;
  });
  let filled = 0; let rejected = 0; const errors: string[] = [];
  for (const order of rows) {
    try {
      const quote = await getPortfolioQuote(order.assetMint);
      if (!quote || quote.stale) continue;
      const buy = quote.priceUsdUnits + (quote.priceUsdUnits * 20n + 5000n) / 10000n;
      const sell = quote.priceUsdUnits - (quote.priceUsdUnits * 20n + 5000n) / 10000n;
      const limitUnits = order.limitPriceUnits ? BigInt(order.limitPriceUnits) : BigInt(order.limitPriceCents || '0') * PRICE_UNITS_PER_CENT;
      const stopUnits = order.stopPriceUnits ? BigInt(order.stopPriceUnits) : BigInt(order.stopPriceCents || '0') * PRICE_UNITS_PER_CENT;
      const trigger = order.orderType === 'limit' ? (order.side === 'buy' ? buy <= limitUnits : sell >= limitUnits)
        : order.orderType === 'stop_loss' ? order.side === 'sell' && sell <= stopUnits
        : order.orderType === 'take_profit' ? order.side === 'sell' && sell >= stopUnits : false;
      if (!trigger) continue;
      const portfolio = await db.prepare(`SELECT user_id AS "userId" FROM token_monitor.demo_portfolios WHERE id = ?`).get(order.portfolioId) as { userId: string } | undefined;
      if (!portfolio) continue;
      await executeMarketOrder({ portfolioId: order.portfolioId, userId: portfolio.userId, side: order.side,
        quantityUnits: BigInt(order.quantityUnits), assetMint: order.assetMint, idempotencyKey: `pending-${order.id}`,
        pendingOrderId: order.id, quoteOverride: quote });
      filled++;
    } catch (error) {
      // Another worker or the user may have processed/cancelled it meanwhile.
      if (!(error instanceof PortfolioTradingError)) { errors.push(`${order.id}: Temporary execution failure`); continue; }
      const message = error.message;
      const changed = await db.transaction(async () => {
        const current = await db.prepare(`SELECT reserved_cash_cents AS "reservedCash" FROM token_monitor.demo_portfolio_orders WHERE id = ? AND status = 'pending'`).get(order.id) as { reservedCash: string } | undefined;
        if (!current) return false;
        await db.prepare(`UPDATE token_monitor.demo_portfolio_orders SET status = 'rejected', reserved_cash_cents = '0', reserved_quantity_units = '0', updated_at = ?, rejection_reason = ? WHERE id = ? AND status = 'pending'`).run(Date.now(), message, order.id);
        if (BigInt(current.reservedCash) > 0n) await db.prepare(`UPDATE token_monitor.demo_portfolios SET reserved_cash_cents = CAST(GREATEST(0, CAST(reserved_cash_cents AS BIGINT) - ?) AS TEXT), updated_at = ? WHERE id = ?`).run(current.reservedCash, Date.now(), order.portfolioId);
        return true;
      });
      if (changed) { rejected++; errors.push(`${order.id}: ${message}`); }
    }
  }
  return { processed: rows.length, filled, expired, cancelled: 0, rejected, errors };
}
