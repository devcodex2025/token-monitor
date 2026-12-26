import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/getAuthenticatedUser';
import { getPortfolioById, getRawDatabase } from '@/lib/portfolioDb';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }
  const { id: portfolioId } = await params;
  const portfolio = await getPortfolioById(portfolioId, user.id);
  if (!portfolio) {
    return NextResponse.json({ error: 'Portfolio not found' }, { status: 404 });
  }
  const limit = Math.min(
    500,
    Math.max(1, Number(request.nextUrl.searchParams.get('limit') || 200))
  );
  const snapshots = await getRawDatabase().prepare(`
    SELECT id, portfolio_id AS "portfolioId", session_id AS "sessionId",
      cash_balance_cents AS "cashBalanceCents",
      positions_value_cents AS "positionsValueCents",
      portfolio_value_cents AS "portfolioValueCents",
      realized_pnl_cents AS "realizedPnlCents",
      unrealized_pnl_cents AS "unrealizedPnlCents",
      observed_at AS "observedAt",
      data_source AS "dataSource"
    FROM token_monitor.demo_portfolio_snapshots
    WHERE portfolio_id = ? AND session_id = ?
    ORDER BY observed_at DESC
    LIMIT ?
  `).all(portfolio.id, portfolio.sessionId, limit);
  return NextResponse.json({ snapshots });
}
