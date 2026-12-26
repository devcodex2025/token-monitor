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
    200,
    Math.max(1, Number(request.nextUrl.searchParams.get('limit') || 50))
  );
  const events = await getRawDatabase().prepare(`
    SELECT id, portfolio_id AS "portfolioId", session_id AS "sessionId",
      event_type AS "eventType", asset_mint AS "assetMint",
      asset_symbol AS "assetSymbol", title, detail, created_at AS "createdAt"
    FROM token_monitor.demo_portfolio_events
    WHERE portfolio_id = ? AND session_id = ?
    ORDER BY created_at DESC
    LIMIT ?
  `).all(portfolio.id, portfolio.sessionId, limit);
  return NextResponse.json({ events });
}
