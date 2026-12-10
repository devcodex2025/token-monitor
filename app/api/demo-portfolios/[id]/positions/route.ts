import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/getAuthenticatedUser';
import { getPortfolioById, getRawDatabase } from '@/lib/portfolioDb';
import { getPortfolioQuote } from '@/lib/portfolioQuotes';
import { QUANTITY_SCALE } from '@/lib/portfolioAccounting';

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
  const rows = getRawDatabase().prepare(`
    SELECT id, portfolio_id AS portfolioId, session_id AS sessionId,
      asset_mint AS assetMint, asset_name AS assetName,
      asset_symbol AS assetSymbol, asset_issuer AS assetIssuer,
      quantity_units AS quantityUnits,
      average_entry_price_cents AS averageEntryPriceCents,
      cost_basis_cents AS costBasisCents,
      realized_pnl_cents AS realizedPnlCents,
      first_purchase_at AS firstPurchaseAt,
      last_trade_at AS lastTradeAt,
      updated_at AS updatedAt
    FROM demo_portfolio_positions
    WHERE portfolio_id = ? AND session_id = ?
  `).all(portfolio.id, portfolio.sessionId) as Array<{
    id: string;
    portfolioId: string;
    sessionId: string;
    assetMint: string;
    assetName: string;
    assetSymbol: string;
    assetIssuer: string | null;
    quantityUnits: string;
    averageEntryPriceCents: string;
    costBasisCents: string;
    realizedPnlCents: string;
    firstPurchaseAt: number;
    lastTradeAt: number;
    updatedAt: number;
  }>;

  const positions = [];
  let incomplete = false;
  for (const row of rows) {
    const quote = await getPortfolioQuote(row.assetMint);
    if (!quote || quote.stale) {
      incomplete = true;
      positions.push({
        ...row,
        currentPriceCents: null,
        marketValueCents: null,
        unrealizedPnlCents: null,
        returnPct: null,
        quoteTimestamp: null,
        dataSource: null,
        stale: true,
      });
      continue;
    }
    const quantity = BigInt(row.quantityUnits);
    const costBasis = BigInt(row.costBasisCents);
    const marketValue =
      (quantity * quote.priceUsdCents + QUANTITY_SCALE / 2n) /
      QUANTITY_SCALE;
    const unrealizedPnl = marketValue - costBasis;
    const returnPct =
      costBasis > 0n
        ? Number((unrealizedPnl * 10000n) / costBasis) / 100
        : null;
    positions.push({
      ...row,
      currentPriceCents: quote.priceUsdCents.toString(),
      marketValueCents: marketValue.toString(),
      unrealizedPnlCents: unrealizedPnl.toString(),
      returnPct,
      quoteTimestamp: quote.quoteTimestamp,
      dataSource: quote.dataSource,
      stale: false,
    });
  }
  return NextResponse.json({
    positions,
    incomplete,
  });
}
