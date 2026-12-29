import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/getAuthenticatedUser';
import { getPortfolioById, getRawDatabase } from '@/lib/portfolioDb';
import { safeErrorDetails } from '@/lib/safeError';

export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; orderId: string }> }
) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    if (request.headers.get('sec-fetch-site') === 'cross-site') {
      return NextResponse.json({ error: 'Cross-site requests are not allowed.' }, { status: 403 });
    }
    const { id: portfolioId, orderId } = await params;
    const portfolio = await getPortfolioById(portfolioId, user.id);
    if (!portfolio) {
      return NextResponse.json({ error: 'Portfolio not found' }, { status: 404 });
    }
    const db = getRawDatabase();
    const now = Date.now();
    const outcome = await db.transaction(async () => {
      const order = await db.prepare(`SELECT id, status, reserved_cash_cents AS "reservedCashCents"
        FROM token_monitor.demo_portfolio_orders WHERE id = ? AND portfolio_id = ?`).get(orderId, portfolio.id) as
        { id: string; status: string; reservedCashCents: string } | undefined;
      if (!order) return 'missing';
      if (order.status !== 'pending') return 'closed';
      const updated = await db.prepare(`UPDATE token_monitor.demo_portfolio_orders SET status = 'cancelled', reserved_cash_cents = '0',
        reserved_quantity_units = '0', updated_at = ?, rejection_reason = 'Cancelled by user'
        WHERE id = ? AND status = 'pending'`).run(now, order.id);
      if (!updated.changes) return 'closed';
      const reserved = BigInt(order.reservedCashCents);
      if (reserved > 0n) await db.prepare(`UPDATE token_monitor.demo_portfolios SET reserved_cash_cents = CAST(GREATEST(0, CAST(reserved_cash_cents AS BIGINT) - ?) AS TEXT), updated_at = ? WHERE id = ?`).run(reserved.toString(), now, portfolio.id);
      return 'cancelled';
    });
    if (outcome === 'missing') return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    if (outcome !== 'cancelled') return NextResponse.json({ error: 'Order is no longer pending' }, { status: 409 });
    return NextResponse.json({
      cancelled: true,
      orderId,
    });
  } catch (error) {
    console.error('Demo order cancellation failed:', safeErrorDetails(error));
    return NextResponse.json({ error: 'Demo order cancellation is temporarily unavailable.' }, {
      status: 503, headers: { 'Cache-Control': 'private, no-store' },
    });
  }
}
