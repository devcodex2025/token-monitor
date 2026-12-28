import { NextRequest, NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { getAuthenticatedUser } from '@/lib/getAuthenticatedUser';
import { getPortfolioById, getRawDatabase } from '@/lib/portfolioDb';
import { parseUsdToCents } from '@/lib/portfolioAccounting';
import { readRequestJson, RequestJsonError } from '@/lib/requestJson';

export const dynamic = 'force-dynamic';

export async function POST(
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
  let body: unknown;
  try {
    body = await readRequestJson(request, 4096);
  } catch (error) {
    if (error instanceof RequestJsonError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'A JSON object is required' }, { status: 400 });
  }
  const startingCapitalCents = 'startingCapitalUsd' in body
    ? typeof body.startingCapitalUsd === 'string' || typeof body.startingCapitalUsd === 'number'
      ? parseUsdToCents(body.startingCapitalUsd) : null
    : parseUsdToCents('100000');
  if (
    startingCapitalCents === null ||
    startingCapitalCents < 1000n ||
    startingCapitalCents > 100_000_000n
  ) {
    return NextResponse.json(
      { error: 'Starting virtual capital must be between $10.00 and $1,000,000.00' },
      { status: 400 }
    );
  }
  const db = getRawDatabase();
  const now = Date.now();
  const newSessionId = crypto.randomUUID();
  const reset = await db.transaction(async () => {
    const current = await getPortfolioById(portfolioId, user.id);
    if (current?.sessionId !== portfolio.sessionId) return false;
    await db.prepare(`
      UPDATE token_monitor.demo_portfolio_sessions
      SET status = 'reset', ending_at = ?
      WHERE id = ?
    `).run(now, portfolio.sessionId);
    await db.prepare(`
      UPDATE token_monitor.demo_portfolio_orders
      SET status = 'cancelled',
        updated_at = ?,
        rejection_reason = 'Cancelled during portfolio reset'
      WHERE portfolio_id = ? AND status IN ('pending', 'partially_filled')
    `).run(now, portfolio.id);
    await db.prepare(`
      INSERT INTO token_monitor.demo_portfolio_sessions (
        id, portfolio_id, user_id, portfolio_type,
        initial_capital_cents, starting_at, status
      ) VALUES (?, ?, ?, ?, ?, ?, 'active')
    `).run(
      newSessionId,
      portfolio.id,
      user.id,
      portfolio.portfolioType,
      startingCapitalCents.toString(),
      now
    );
    await db.prepare(`
      UPDATE token_monitor.demo_portfolios
      SET session_id = ?,
        initial_capital_cents = ?,
        cash_balance_cents = ?,
        reserved_cash_cents = '0',
        updated_at = ?
      WHERE id = ? AND user_id = ?
    `).run(
      newSessionId,
      startingCapitalCents.toString(),
      startingCapitalCents.toString(),
      now,
      portfolio.id,
      user.id
    );
    await db.prepare(`
      DELETE FROM token_monitor.demo_portfolio_positions
      WHERE portfolio_id = ? AND session_id = ?
    `).run(portfolio.id, portfolio.sessionId);
    await db.prepare(`
      INSERT INTO token_monitor.demo_portfolio_ledger (
        id, portfolio_id, session_id, entry_type,
        credit_cash_cents, memo, created_at
      ) VALUES (?, ?, ?, 'portfolio_reset', ?, 'New virtual starting capital', ?)
    `).run(
      crypto.randomUUID(),
      portfolio.id,
      newSessionId,
      startingCapitalCents.toString(),
      now
    );
    await db.prepare(`
      INSERT INTO token_monitor.demo_portfolio_events (
        id, portfolio_id, session_id, event_type,
        title, detail, created_at
      ) VALUES (?, ?, ?, 'portfolio_reset', 'Demo portfolio reset',
        'Previous session archived and virtual starting capital reset', ?)
    `).run(
      crypto.randomUUID(),
      portfolio.id,
      newSessionId,
      now
    );
    return true;
  });
  if (!reset) return NextResponse.json({ error: 'Portfolio already reset. Refresh to see the current session.' }, { status: 409 });
  const resetPortfolio = await getPortfolioById(portfolio.id, user.id);
  return NextResponse.json({
    portfolio: resetPortfolio,
    reset: true,
  });
}
