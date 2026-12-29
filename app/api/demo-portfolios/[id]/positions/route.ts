import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/getAuthenticatedUser';
import { getPortfolioById, getRawDatabase } from '@/lib/portfolioDb';
import { getAllocationQuotes, getPortfolioQuote } from '@/lib/portfolioQuotes';
import { grossValueCentsFromPriceUnits, priceUnitsToUsdString, legacyPriceCents, PRICE_UNITS_PER_CENT } from '@/lib/portfolioAccounting';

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
  const rows = await getRawDatabase().prepare(`
    SELECT id, portfolio_id AS "portfolioId", session_id AS "sessionId",
      asset_mint AS "assetMint", asset_name AS "assetName",
      asset_symbol AS "assetSymbol", asset_issuer AS "assetIssuer",
      quantity_units AS "quantityUnits",
      average_entry_price_cents AS "averageEntryPriceCents",
      average_entry_price_units AS "averageEntryPriceUnits",
      cost_basis_cents AS "costBasisCents",
      realized_pnl_cents AS "realizedPnlCents",
      first_purchase_at AS "firstPurchaseAt",
      last_trade_at AS "lastTradeAt",
      updated_at AS "updatedAt"
    FROM token_monitor.demo_portfolio_positions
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
    averageEntryPriceUnits: string | null;
    costBasisCents: string;
    realizedPnlCents: string;
    firstPurchaseAt: number;
    lastTradeAt: number;
    updatedAt: number;
  }>;

  if (request.nextUrl.searchParams.get('purpose') === 'allocation') {
    const held = rows.filter(row => BigInt(row.quantityUnits) > 0n);
    const quotes = await getAllocationQuotes(held.map(row => row.assetMint), portfolio.portfolioType === 'stocks');
    return NextResponse.json({
      positions: held.map(({ assetMint, assetSymbol, quantityUnits }) => {
        const quote = quotes.get(assetMint);
        return {
          assetMint, assetSymbol, quantityUnits,
          allocationValueCents: quote
            ? grossValueCentsFromPriceUnits(BigInt(quantityUnits), quote.priceUsdUnits).toString()
            : null,
          quoteTimestamp: quote?.quoteTimestamp ?? null,
          reference: quote?.reference ?? false,
          delayed: quote?.stale ?? false,
        };
      }),
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  }
  const positions = [];
  let incomplete = false;
  for (const row of rows) {
    const averageUnits = row.averageEntryPriceUnits ? BigInt(row.averageEntryPriceUnits) : BigInt(row.averageEntryPriceCents) * PRICE_UNITS_PER_CENT;
    const averageEntryPriceUsd = priceUnitsToUsdString(averageUnits);
    const quote = await getPortfolioQuote(row.assetMint);
    if (!quote || quote.stale) {
      incomplete = true;
      positions.push({
        ...row,
        currentPriceCents: null,
        currentPriceUsd: null,
        averageEntryPriceUsd,
        averageEntryPriceCents: legacyPriceCents(averageUnits),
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
    const marketValue = grossValueCentsFromPriceUnits(quantity, quote.priceUsdUnits);
    const unrealizedPnl = marketValue - costBasis;
    const returnPct =
      costBasis > 0n
        ? Number((unrealizedPnl * 10000n) / costBasis) / 100
        : null;
    positions.push({
      ...row,
      currentPriceCents: quote.legacyPriceAccurate ? quote.priceUsdCents.toString() : null,
      currentPriceUsd: priceUnitsToUsdString(quote.priceUsdUnits),
      averageEntryPriceUsd,
      averageEntryPriceCents: legacyPriceCents(averageUnits),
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
