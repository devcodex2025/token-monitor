import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/getAuthenticatedUser';
import { getPortfolioById, getRawDatabase } from '@/lib/portfolioDb';

export const dynamic = 'force-dynamic';

export async function POST(
  _request: NextRequest,
  { params }: { params: { id: string; orderId: string } }
) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }
  const portfolio = getPortfolioById(params.id, user.id);
  if (!portfolio) {
    return NextResponse.json({ error: 'Portfolio not found' }, { status: 404 });
  }
  const db = getRawDatabase();
  const order = db.prepare(`
    SELECT id, status, reserved_cash_cents AS reservedCashCents
    FROM demo_portfolio_orders
    WHERE id = ? AND portfolio_id = ?
  `).get(params.orderId, portfolio.id) as
    | { id: string; status: string; reservedCashCents: string }
    | undefined;
  if (!order) {
    return NextResponse.json({ error: 'Order not found' }, { status: 404 });
  }
  if (
    order.status !== 'pending' &&
    order.status !== 'partially_filled'
  ) {
    return NextResponse.json(
      { error: `Order is already ${order.status}` },
      { status: 409 }
    );
  }
  const now = Date.now();
  const reservedCash = BigInt(order.reservedCashCents);
  db.transaction(() => {
    db.prepare(`
      UPDATE demo_portfolio_orders
      SET status = 'cancelled',
        reserved_cash_cents = '0',
        reserved_quantity_units = '0',
        updated_at = ?,
        rejection_reason = 'Cancelled by user'
      WHERE id = ?
    `).run(now, order.id);
    if (reservedCash > 0n) {
      db.prepare(`
        UPDATE demo_portfolios
        SET reserved_cash_cents =
          CASE
            WHEN CAST(reserved_cash_cents AS TEXT) = '0' THEN '0'
            ELSE (CAST(reserved_cash_cents AS INTEGER) - ?)
          END,
          updated_at = ?
        WHERE id = ?
      `).run(reservedCash.toString(), now, portfolio.id);
    }
  })();
  return NextResponse.json({
    cancelled: true,
    orderId: order.id,
  });
}
