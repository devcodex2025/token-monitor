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
  const page = Number(request.nextUrl.searchParams.get('page') || 1);
  const requestedLimit = Number(request.nextUrl.searchParams.get('limit') || 50);
  if (!Number.isSafeInteger(page) || page < 1 ||
      !Number.isSafeInteger(requestedLimit) || requestedLimit < 1) {
    return NextResponse.json({ error: 'Page and limit must be positive safe integers.' }, { status: 400 });
  }
  const limit = Math.min(200, requestedLimit);
  const side = request.nextUrl.searchParams.get('side');
  if (side && side !== 'all' && side !== 'buy' && side !== 'sell') {
    return NextResponse.json({ error: 'Side must be buy, sell, or all.' }, { status: 400 });
  }
  const offset = (page - 1) * limit;
  if (!Number.isSafeInteger(offset)) {
    return NextResponse.json({ error: 'Requested page is too large.' }, { status: 400 });
  }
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
  const countArgs = [...args];
  sql += ' ORDER BY executed_at DESC, trade_sequence DESC LIMIT ? OFFSET ?';
  args.push(limit, offset);
  const rows = await getRawDatabase().prepare(sql).all(...args) as Array<Record<string, unknown>>;
  const trades = rows.map((row) => {
    const units = typeof row.executionPriceUnits === 'string' ? BigInt(row.executionPriceUnits) : BigInt(String(row.executionPriceCents)) * PRICE_UNITS_PER_CENT;
    return { ...row, executionPriceCents: legacyPriceCents(units), executionPriceUsd: priceUnitsToUsdString(units) };
  });
  const countRow = await getRawDatabase().prepare(`
    SELECT COUNT(*) AS count
    FROM token_monitor.demo_portfolio_trades
    WHERE portfolio_id = ? ${side === 'buy' || side === 'sell' ? 'AND side = ?' : ''}
  `).get(...countArgs) as { count: number };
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
