import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/getAuthenticatedUser';
import { getPortfolioById, getRawDatabase } from '@/lib/portfolioDb';
import { getPortfolioQuote } from '@/lib/portfolioQuotes';
import { grossValueCentsFromPriceUnits } from '@/lib/portfolioAccounting';
import { tradeMetrics, valuationMetrics, type TradeSample } from '@/lib/portfolioMetrics';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: NextRequest,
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
  const db = getRawDatabase();
  const positions = await db.prepare(`
    SELECT asset_mint AS "assetMint", quantity_units AS "quantityUnits",
      cost_basis_cents AS "costBasisCents",
      realized_pnl_cents AS "realizedPnlCents"
    FROM token_monitor.demo_portfolio_positions
    WHERE portfolio_id = ? AND session_id = ?
  `).all(portfolio.id, portfolio.sessionId) as Array<{
    assetMint: string;
    quantityUnits: string;
    costBasisCents: string;
    realizedPnlCents: string;
  }>;

  const sources = new Set(['Demo portfolio ledger']);
  const quoteTimes: number[] = [];
  let positionsValue = 0n;
  let unrealizedPnl = 0n;
  let incomplete = false;
  for (const position of positions) {
    const quote = await getPortfolioQuote(position.assetMint);
    if (!quote || quote.stale) {
      incomplete = true;
      continue;
    }
    sources.add(quote.dataSource);
    quoteTimes.push(quote.quoteTimestamp);
    const quantity = BigInt(position.quantityUnits);
    const costBasis = BigInt(position.costBasisCents);
    const value = grossValueCentsFromPriceUnits(quantity, quote.priceUsdUnits);
    positionsValue += value;
    unrealizedPnl += value - costBasis;
  }

  const cash = BigInt(portfolio.cashBalanceCents);
  const initial = BigInt(portfolio.initialCapitalCents);
  const portfolioValue =
    incomplete ? null : cash + positionsValue;
  const totalReturnPct =
    portfolioValue !== null && initial > 0n
      ? Number(((portfolioValue - initial) * 10000n) / initial) / 100
      : null;

  const trades = await db.prepare(`
    SELECT side, asset_mint AS "assetMint", quantity_units AS "quantityUnits", executed_at AS "executedAt",
           realized_pnl_cents AS "realizedPnlCents", trading_fee_cents AS "tradingFeeCents"
    FROM token_monitor.demo_portfolio_trades WHERE portfolio_id = ? AND session_id = ?
    ORDER BY executed_at, trade_sequence
  `).all(portfolio.id, portfolio.sessionId) as TradeSample[];
  const performance = tradeMetrics(trades);
  const observedAt = Date.now();
  const dataSource = [...sources].join(' + ');
  if (portfolioValue !== null) {
    await db.prepare(`
      INSERT INTO token_monitor.demo_portfolio_snapshots (
        id, portfolio_id, session_id, cash_balance_cents,
        positions_value_cents, portfolio_value_cents,
        realized_pnl_cents, unrealized_pnl_cents,
        observed_at, data_source
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING
    `).run(
      `${portfolio.id}:${observedAt}`,
      portfolio.id,
      portfolio.sessionId,
      cash.toString(),
      positionsValue.toString(),
      portfolioValue.toString(),
      performance.realizedPnlCents,
      unrealizedPnl.toString(),
      observedAt,
      dataSource
    );
  }

  const history = await db.prepare(`
    SELECT observed_at AS "observedAt", portfolio_value_cents AS "portfolioValueCents"
    FROM token_monitor.demo_portfolio_snapshots WHERE portfolio_id = ? AND session_id = ?
      AND observed_at BETWEEN ? AND ? ORDER BY observed_at
  `).all(portfolio.id, portfolio.sessionId, observedAt - 169 * 3600000, observedAt) as
    Array<{ observedAt: number; portfolioValueCents: string }>;
  return NextResponse.json({
    dataSource, observedAt,
    oldestQuoteAt: quoteTimes.length ? Math.min(...quoteTimes) : null,
    newestQuoteAt: quoteTimes.length ? Math.max(...quoteTimes) : null,
    cashBalanceCents: cash.toString(),
    initialCapitalCents: initial.toString(),
    positionsValueCents: incomplete ? null : positionsValue.toString(),
    portfolioValueCents: portfolioValue?.toString() || null,
    unrealizedPnlCents: incomplete ? null : unrealizedPnl.toString(),
    totalReturnPct,
    ...performance,
    ...valuationMetrics(history, observedAt),
    annualizedReturnPct: null,
    activePositionCount: positions.length,
    valuationIncomplete: incomplete,
  });
}
