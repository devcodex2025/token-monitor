import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/getAuthenticatedUser';
import { priceUnitsToUsdString, legacyPriceCents, PRICE_UNITS_PER_CENT } from '@/lib/portfolioAccounting';
import { getPortfolioById, getRawDatabase } from '@/lib/portfolioDb';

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
  const trades = await getRawDatabase().prepare(`
    SELECT id, executed_at AS "executedAt", asset_mint AS "assetMint",
      asset_name AS "assetName", asset_symbol AS "assetSymbol",
      side, order_type AS "orderType", quantity_units AS "quantityUnits",
      execution_price_cents AS "executionPriceCents", execution_price_units AS "executionPriceUnits",
      gross_value_cents AS "grossValueCents",
      trading_fee_cents AS "tradingFeeCents",
      slippage_cents AS "slippageCents",
      net_value_cents AS "netValueCents",
      realized_pnl_cents AS "realizedPnlCents",
      data_source AS "dataSource", quote_timestamp AS "quoteTimestamp"
    FROM token_monitor.demo_portfolio_trades
    WHERE portfolio_id = ? AND session_id = ?
    ORDER BY executed_at ASC
  `).all(portfolio.id, portfolio.sessionId) as Array<
    Record<string, string | number | null>
  >;
  const columns = [
    'id',
    'executedAt',
    'assetMint',
    'assetName',
    'assetSymbol',
    'side',
    'orderType',
    'quantityUnits',
    'executionPriceCents',
    'executionPriceUsd',
    'grossValueCents',
    'tradingFeeCents',
    'slippageCents',
    'netValueCents',
    'realizedPnlCents',
    'dataSource',
    'quoteTimestamp',
  ];
  for (const trade of trades) {
    const units = typeof trade.executionPriceUnits === 'string' ? BigInt(trade.executionPriceUnits) : BigInt(String(trade.executionPriceCents)) * PRICE_UNITS_PER_CENT;
    trade.executionPriceUsd = priceUnitsToUsdString(units);
    trade.executionPriceCents = legacyPriceCents(units);
  }
  const csvEscape = (value: string | number | null) =>
    `"${String(value ?? '').replace(/"/g, '""')}"`;
  const csv =
    columns.join(',') +
    '\n' +
    trades
      .map((trade) =>
        columns
          .map((column) => csvEscape(trade[column]))
          .join(',')
      )
      .join('\n');
  return new NextResponse(csv, {
    status: 200,
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="demo-trades-${portfolio.id}.csv"`,
    },
  });
}
