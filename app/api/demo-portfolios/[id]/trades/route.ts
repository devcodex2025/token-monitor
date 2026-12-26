import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/getAuthenticatedUser';
import { priceUnitsToUsdString, legacyPriceCents, PRICE_UNITS_PER_CENT } from '@/lib/portfolioAccounting';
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
  const page = Math.max(1, Number(request.nextUrl.searchParams.get('page') || 1));
  const limit = Math.min(
    200,
    Math.max(1, Number(request.nextUrl.searchParams.get('limit') || 50))
  );
  const side = request.nextUrl.searchParams.get('side');
  const offset = (page - 1) * limit;
  let sql = `
    SELECT id, portfolio_id AS "portfolioId", session_id AS "sessionId",
      asset_mint AS "assetMint", asset_name AS "assetName",
      asset_symbol AS "assetSymbol", side, order_type AS "orderType",
      quantity_units AS "quantityUnits",
      execution_price_cents AS "executionPriceCents", execution_price_units AS "executionPriceUnits",
      gross_value_cents AS "grossValueCents",
      trading_fee_cents AS "tradingFeeCents",
      slippage_cents AS "slippageCents",
      net_value_cents AS "netValueCents",
      realized_pnl_cents AS "realizedPnlCents",
      data_source AS "dataSource",
      quote_timestamp AS "quoteTimestamp",
      idempotency_key AS "idempotencyKey",
      executed_at AS "executedAt"
    FROM token_monitor.demo_portfolio_trades
    WHERE portfolio_id = ?
  `;
  const args: Array<string | number> = [portfolio.id];
  if (side === 'buy' || side === 'sell') {
    sql += ' AND side = ?';
    args.push(side);
  }
  sql += ' ORDER BY executed_at DESC LIMIT ? OFFSET ?';
  args.push(limit, offset);
  const rows = await getRawDatabase().prepare(sql).all(...args) as Array<Record<string, unknown>>;
  const trades = rows.map((row) => {
    const units = typeof row.executionPriceUnits === 'string' ? BigInt(row.executionPriceUnits) : BigInt(String(row.executionPriceCents)) * PRICE_UNITS_PER_CENT;
    return { ...row, executionPriceCents: legacyPriceCents(units), executionPriceUsd: priceUnitsToUsdString(units) };
  });
  const countRow = await getRawDatabase().prepare(`
    SELECT COUNT(*) AS count
    FROM token_monitor.demo_portfolio_trades
    WHERE portfolio_id = ?
  `).get(portfolio.id) as { count: number };
  return NextResponse.json({
    trades,
    pagination: {
      page,
      limit,
      total: countRow.count,
      totalPages: Math.ceil(countRow.count / limit),
    },
  });
}
