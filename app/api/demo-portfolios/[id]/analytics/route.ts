import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/getAuthenticatedUser';
import { getPortfolioById, getRawDatabase } from '@/lib/portfolioDb';
import { getPortfolioQuote } from '@/lib/portfolioQuotes';
import { QUANTITY_SCALE } from '@/lib/portfolioAccounting';
import crypto from 'node:crypto';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: NextRequest,
  { params }: { params: { id: string } }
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
  const positions = db.prepare(`
    SELECT asset_mint AS assetMint, quantity_units AS quantityUnits,
      cost_basis_cents AS costBasisCents,
      realized_pnl_cents AS realizedPnlCents
    FROM demo_portfolio_positions
    WHERE portfolio_id = ? AND session_id = ?
  `).all(portfolio.id, portfolio.sessionId) as Array<{
    assetMint: string;
    quantityUnits: string;
    costBasisCents: string;
    realizedPnlCents: string;
  }>;

  let positionsValue = 0n;
  let unrealizedPnl = 0n;
  let incomplete = false;
  for (const position of positions) {
    const quote = await getPortfolioQuote(position.assetMint);
    if (!quote || quote.stale) {
      incomplete = true;
      continue;
    }
    const quantity = BigInt(position.quantityUnits);
    const costBasis = BigInt(position.costBasisCents);
    const value =
      (quantity * quote.priceUsdCents + QUANTITY_SCALE / 2n) /
      QUANTITY_SCALE;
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

  const trades = db.prepare(`
    SELECT side, realized_pnl_cents AS realizedPnlCents,
      trading_fee_cents AS tradingFeeCents
    FROM demo_portfolio_trades
    WHERE portfolio_id = ? AND session_id = ?
  `).all(portfolio.id, portfolio.sessionId) as Array<{
    side: 'buy' | 'sell';
    realizedPnlCents: string | null;
    tradingFeeCents: string;
  }>;
  let realizedPnl = 0n;
  let totalFees = 0n;
  let profitableClosedTrades = 0;
  let unprofitableClosedTrades = 0;
  for (const trade of trades) {
    totalFees += BigInt(trade.tradingFeeCents);
    if (trade.realizedPnlCents !== null) {
      const pnl = BigInt(trade.realizedPnlCents);
      realizedPnl += pnl;
      if (pnl > 0n) profitableClosedTrades += 1;
      if (pnl < 0n) unprofitableClosedTrades += 1;
    }
  }
  const closedTrades =
    profitableClosedTrades + unprofitableClosedTrades;
  const winRate =
    closedTrades > 0
      ? Number((BigInt(profitableClosedTrades) * 10000n) /
          BigInt(closedTrades)) / 100
      : null;

  if (portfolioValue !== null) {
    db.prepare(`
      INSERT OR REPLACE INTO demo_portfolio_snapshots (
        id, portfolio_id, session_id, cash_balance_cents,
        positions_value_cents, portfolio_value_cents,
        realized_pnl_cents, unrealized_pnl_cents,
        observed_at, data_source
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      `${portfolio.id}:${Date.now()}`,
      portfolio.id,
      portfolio.sessionId,
      cash.toString(),
      positionsValue.toString(),
      portfolioValue.toString(),
      realizedPnl.toString(),
      unrealizedPnl.toString(),
      Date.now(),
      'CoinGecko / GeckoTerminal quote cache'
    );
  }

  return NextResponse.json({
    cashBalanceCents: cash.toString(),
    initialCapitalCents: initial.toString(),
    positionsValueCents: incomplete ? null : positionsValue.toString(),
    portfolioValueCents: portfolioValue?.toString() || null,
    realizedPnlCents: realizedPnl.toString(),
    unrealizedPnlCents: incomplete ? null : unrealizedPnl.toString(),
    totalReturnPct,
    dailyPortfolioChangePct: null,
    annualizedReturnPct: null,
    maximumDrawdownPct: null,
    volatilityPct: null,
    winRate,
    profitableClosedTrades,
    unprofitableClosedTrades,
    profitFactor: null,
    averageHoldingPeriodMinutes: null,
    totalFeesCents: totalFees.toString(),
    bestTradeCents: null,
    worstTradeCents: null,
    activePositionCount: positions.length,
    completedTradeCount: closedTrades,
    valuationIncomplete: incomplete,
  });
}
