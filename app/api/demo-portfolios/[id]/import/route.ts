import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { membership } from '@/lib/entitlements';
import { getAuthenticatedUser } from '@/lib/getAuthenticatedUser';
import { getPortfolioById, getRawDatabase } from '@/lib/portfolioDb';
import { MAX_IMPORT_BYTES, parsePortfolioImport } from '@/lib/portfolioImportFormat';
import { canonicalMintAddress, getPortfolioQuote, type PortfolioQuote } from '@/lib/portfolioQuotes';
import { executeMarketOrder, PortfolioTradingError } from '@/lib/portfolioTrading';
import { readRequestJson, RequestJsonError } from '@/lib/requestJson';
import { discoverTokenizedStocks } from '@/lib/tokenizedStocks';

export const dynamic = 'force-dynamic';

export async function POST(request: Request, { params }: { params: { id: string } }) {
  const errorResponse = (error: string, status: number) => NextResponse.json({ error }, { status });
  try {
    const user = await getAuthenticatedUser();
    if (!user) return errorResponse('Sign in to import a demo portfolio.', 401);
    const portfolio = await getPortfolioById(params.id, user.id);
    if (!portfolio) return errorResponse('Portfolio not found.', 404);
    if ((await membership(user.id)).plan !== 'premium') return errorResponse('Premium is required for JSON import.', 403);

    const payload = await readRequestJson(request, MAX_IMPORT_BYTES);
    if (!payload || typeof payload !== 'object' || !('items' in payload) || !('sessionId' in payload)
        || Object.keys(payload).length !== 2) return errorResponse('Invalid import request.', 400);
    if (payload.sessionId !== portfolio.sessionId) return errorResponse('The portfolio was reset. Select the file again.', 409);
    let items;
    try {
      items = parsePortfolioImport(payload.items, portfolio.portfolioType);
    } catch (error) {
      return errorResponse((error as Error).message, 400);
    }

    const { assets } = await discoverTokenizedStocks();
    if (!assets.length) return errorResponse('The verified stock catalogue is unavailable. Try again later.', 503);
    const used = new Set<string>();
    const resolved = items.map((item, index) => {
      const ticker = item.symbol;
      const exact = ticker && assets.find((asset) => asset.tokenTicker.toUpperCase() === ticker);
      const matches = ticker ? assets.filter((asset) => asset.underlyingTicker.toUpperCase() === ticker) : [];
      const mint = item.mint ? canonicalMintAddress(item.mint) : (exact || (matches.length === 1 ? matches[0] : null))?.mintAddress;
      if (!mint) throw new RequestJsonError(`Row ${index + 1}: unknown or ambiguous asset. Use its verified Solana mint.`, 400);
      if (used.has(mint)) throw new RequestJsonError(`Row ${index + 1}: duplicate asset.`, 400);
      used.add(mint);
      const stock = assets.some((asset) => asset.mintAddress === mint);
      if (stock !== (portfolio.portfolioType === 'stocks')) {
        throw new RequestJsonError(`Row ${index + 1}: asset does not belong in this demo portfolio.`, 400);
      }
      return { mint, quantity: item.quantity };
    });
    const digest = createHash('sha256').update(JSON.stringify([...resolved].sort((a, b) => a.mint.localeCompare(b.mint)))).digest('hex');
    const db = getRawDatabase();
    const receipt = db.prepare(`SELECT 1 FROM token_monitor.demo_portfolio_imports WHERE portfolio_id = ? AND session_id = ? AND digest = ?`);
    if (await receipt.get(portfolio.id, portfolio.sessionId, digest)) {
      return NextResponse.json({ imported: resolved.length, repeated: true });
    }

    const quotes: PortfolioQuote[] = [];
    for (let start = 0; start < resolved.length; start += 4) {
      const batch = await Promise.all(resolved.slice(start, start + 4).map(({ mint }) => getPortfolioQuote(mint)));
      for (const [offset, quote] of batch.entries()) {
        if (!quote || quote.stale) return errorResponse(`Row ${start + offset + 1}: a fresh quote is unavailable.`, 409);
        quotes.push(quote);
      }
    }
    const repeated = await db.transaction(async () => {
      const current = await getPortfolioById(portfolio.id, user.id);
      if (current?.sessionId !== portfolio.sessionId || current.status !== 'active') {
        throw new RequestJsonError('The portfolio changed. Select the file again.', 409);
      }
      if ((await membership(user.id)).plan !== 'premium') throw new RequestJsonError('Premium is required for JSON import.', 403);
      const result = await db.prepare(`
        INSERT INTO token_monitor.demo_portfolio_imports (portfolio_id, session_id, digest, imported_count, created_at)
        VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING
      `).run(portfolio.id, portfolio.sessionId, digest, resolved.length, Date.now());
      if (!result.changes) return true;
      for (const [index, item] of resolved.entries()) {
        try {
          await executeMarketOrder({
            userId: user.id, portfolioId: portfolio.id, assetMint: item.mint, side: 'buy',
            quantityText: item.quantity, quoteOverride: quotes[index],
            idempotencyKey: `json-import:${portfolio.sessionId}:${digest}:${index}`,
          });
        } catch (error) {
          if (error instanceof PortfolioTradingError) throw new RequestJsonError(`Row ${index + 1}: ${error.message}`, 409);
          throw error;
        }
      }
      return false;
    });
    return NextResponse.json({ imported: resolved.length, repeated });
  } catch (error) {
    if (error instanceof RequestJsonError) return errorResponse(error.message, error.status);
    return errorResponse('The import could not be completed. Try again.', 503);
  }
}
