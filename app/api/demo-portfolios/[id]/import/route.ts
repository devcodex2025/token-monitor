import { createHash } from 'node:crypto';
import { decode, encode } from 'next-auth/jwt';
import { NextResponse } from 'next/server';
import { membership } from '@/lib/entitlements';
import { getAuthenticatedUser } from '@/lib/getAuthenticatedUser';
import { getPortfolioById, getRawDatabase, type DemoPortfolio } from '@/lib/portfolioDb';
import {
  allocatedUsd, calculateImportAllocation, FULL_WEIGHT, MAX_IMPORT_BYTES, MAX_IMPORT_CONFIRM_BYTES,
  inspectWeightedImport, parseImportBudget, parsePortfolioImport, parseWeightedImport, sumImportWeight,
  type AllocationPreview, type ImportRowIssue,
} from '@/lib/portfolioImportFormat';
import {
  centsToUsdString, parseQuantityUnits, parseUsdPriceUnits, priceUnitsToCents, priceUnitsToUsdString,
  quantityUnitsToString,
} from '@/lib/portfolioAccounting';
import { canonicalMintAddress, getPortfolioImportQuotes, type PortfolioQuote } from '@/lib/portfolioQuotes';
import { executeMarketOrder, PortfolioTradingError } from '@/lib/portfolioTrading';
import { readRequestJson, RequestJsonError } from '@/lib/requestJson';
import { discoverTokenizedStocks } from '@/lib/tokenizedStocks';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const previewSalt = 'demo-portfolio-weighted-import';
const quoteLifetime = 60_000;
type Order = { mint: string; quantity: string; quote: PortfolioQuote; roundGrossDown?: boolean; row?: number };
type PreviewOrder = Pick<Order, 'mint' | 'quantity' | 'roundGrossDown' | 'row'> & {
  priceUsd: string; name: string; symbol: string; dataSource: string; quoteTimestamp: number;
};
type PreviewClaims = {
  portfolioId: string; sessionId: string; userId: string; digest: string;
  budgetCents: string; expiresAt: number; orders: PreviewOrder[];
};

async function resolveAssets<T extends { mint?: string; symbol?: string }>(
  items: T[], type: DemoPortfolio['portfolioType'], weighted = false,
) {
  const { assets } = await discoverTokenizedStocks();
  if (!assets.length) throw new RequestJsonError('The verified stock catalogue is unavailable. Try again later.', 503);
  const byMint = new Map(assets.map(asset => [asset.mintAddress, asset]));
  if (weighted && type === 'stocks') {
    const unavailable = items.flatMap(({ mint }, index) => mint && !byMint.has(mint) ? [{ mint, row: index + 1 }] : []);
    if (unavailable.length === 1) {
      const [{ mint, row }] = unavailable;
      throw new RequestJsonError(`Row ${row}: mint ${mint} is unavailable in the verified tokenized stock catalogue.`, 400);
    }
    if (unavailable.length > 1) {
      throw new RequestJsonError([
        `${unavailable.length} assets are unavailable in the verified tokenized stock catalogue:`,
        ...unavailable.map(({ mint, row }) => `Row ${row}: ${mint}`),
      ].join('\n'), 400);
    }
  }
  const used = new Set<string>();
  return items.map((item, index) => {
    const ticker = item.symbol;
    const exact = ticker && assets.find((asset) => asset.tokenTicker.toUpperCase() === ticker);
    const matches = ticker ? assets.filter((asset) => asset.underlyingTicker.toUpperCase() === ticker) : [];
    const mint = item.mint ? canonicalMintAddress(item.mint) : (exact || (matches.length === 1 ? matches[0] : null))?.mintAddress;
    if (!mint) {
      const issue = ticker
        ? matches.length > 1
          ? `${ticker} matches multiple verified assets. Use the Solana mint to pick one.`
          : `${ticker} is unavailable in the verified tokenized stock catalogue.`
        : 'Enter a valid Solana mint.';
      throw new RequestJsonError(`Row ${index + 1}: ${issue}`, 400);
    }
    const stock = byMint.get(mint);
    if (type === 'stocks' && !stock) {
      throw new RequestJsonError(`Row ${index + 1}: mint ${mint} is unavailable in the verified tokenized stock catalogue.`, 400);
    }
    if (type === 'crypto' && stock) {
      throw new RequestJsonError(`Row ${index + 1}: asset does not belong in this demo portfolio.`, 400);
    }
    const key = weighted && stock ? stock.underlyingTicker.toUpperCase() : mint;
    if (used.has(key)) throw new RequestJsonError(`Row ${index + 1}: duplicate asset.`, 400);
    used.add(key);
    return { ...item, mint, symbol: stock?.underlyingTicker ?? ticker };
  });
}

function digestOf(items: Array<{ mint: string }>, budget?: string) {
  const sorted = [...items].sort((a, b) => a.mint.localeCompare(b.mint));
  // Keep the original digest for existing quantity-based receipts.
  return createHash('sha256').update(JSON.stringify(budget ? { budget, items: sorted } : sorted)).digest('hex');
}

function insufficientCash(portfolio: DemoPortfolio, budgetCents: bigint) {
  return BigInt(portfolio.cashBalanceCents) - BigInt(portfolio.reservedCashCents) < budgetCents;
}

function requireQuote(quote: PortfolioQuote | undefined, index: number) {
  const age = quote ? Date.now() - quote.quoteTimestamp : Infinity;
  if (!quote || quote.priceUsdUnits <= 0n || quote.stale || age < 0 || age >= quoteLifetime) {
    throw new RequestJsonError(`Row ${index + 1}: a fresh USD market price is unavailable.`, 409);
  }
  return quote;
}

async function hasReceipt(portfolio: DemoPortfolio, digest: string) {
  return getRawDatabase().prepare(`
    SELECT imported_count AS "imported" FROM token_monitor.demo_portfolio_imports
    WHERE portfolio_id = ? AND session_id = ? AND digest = ?
  `).get(portfolio.id, portfolio.sessionId, digest) as Promise<{ imported: number } | undefined>;
}

async function executeImport(
  portfolio: DemoPortfolio, digest: string, orders: Order[], allocation?: { budgetCents: bigint; expiresAt: number },
) {
  const db = getRawDatabase();
  return db.transaction(async () => {
    const current = await getPortfolioById(portfolio.id, portfolio.userId);
    if (current?.sessionId !== portfolio.sessionId || current.status !== 'active') {
      throw new RequestJsonError('The portfolio changed. Review your import again.', 409);
    }
    if ((await membership(portfolio.userId)).plan !== 'premium') throw new RequestJsonError('Premium is required for JSON import.', 403);
    const result = await db.prepare(`
      INSERT INTO token_monitor.demo_portfolio_imports (portfolio_id, session_id, digest, imported_count, created_at)
      VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING
    `).run(portfolio.id, portfolio.sessionId, digest, orders.length, Date.now());
    if (!result.changes) return true;
    if (allocation && allocation.expiresAt <= Date.now()) throw new RequestJsonError('The preview expired. Refresh the market prices and review it again.', 409);
    if (allocation && insufficientCash(current, allocation.budgetCents)) {
      throw new RequestJsonError('The import budget exceeds your available virtual cash.', 409);
    }
    for (const [index, item] of orders.entries()) {
      try {
        await executeMarketOrder({
          userId: portfolio.userId, portfolioId: portfolio.id, assetMint: item.mint, side: 'buy',
          quantityText: item.quantity, quoteOverride: item.quote, roundGrossDown: item.roundGrossDown,
          idempotencyKey: `json-import:${portfolio.sessionId}:${digest}:${index}`,
          // Weighted imports settle at the displayed market prices.
          ...(allocation ? { feeBps: 0n, slippageBps: 0n } : {}),
        });
      } catch (error) {
          if (error instanceof PortfolioTradingError) throw new RequestJsonError(`Row ${item.row ?? index + 1}: ${error.message}`, 409);
        throw error;
      }
    }
    return false;
  });
}

async function resolvePartialAssets(
  items: ReturnType<typeof inspectWeightedImport>['rows'], type: DemoPortfolio['portfolioType'], excluded: ImportRowIssue[],
) {
  if (!items.length) return [];
  const { assets } = await discoverTokenizedStocks();
  if (!assets.length) throw new RequestJsonError('The verified stock catalogue is unavailable. Try again later.', 503);
  const stocks = new Map(assets.map(asset => [asset.mintAddress, asset.underlyingTicker]));
  const seen = new Set<string>();
  return items.flatMap(item => {
    const { mint, row } = item;
    const ticker = stocks.get(mint);
    const key = ticker?.toUpperCase() ?? mint;
    const message = !canonicalMintAddress(mint) ? 'Mint must be a valid Solana token address.'
      : type === 'stocks' && !ticker ? 'Mint is unavailable in the verified tokenized stock catalogue.'
      : type === 'crypto' && ticker ? 'Asset does not belong in this demo portfolio.'
      : seen.has(key) ? 'Duplicate asset.' : null;
    if (message) {
      excluded.push({ mint, row, message });
      return [];
    }
    seen.add(key);
    return [{ ...item, symbol: ticker }];
  });
}

async function previewImport(portfolio: DemoPortfolio, items: unknown, budget: unknown, secret: string, allowPartial: boolean) {
  const budgetCents = parseImportBudget(budget);
  if (budgetCents === null) throw new RequestJsonError('Enter a USD budget from $0.01 to $1,000,000 with up to two decimal places.', 400);
  const inspected = allowPartial
    ? validateRows(() => inspectWeightedImport(items))
    : validateRows(() => {
      const parsed = parseWeightedImport(items);
      return { rows: parsed.map((item, index) => ({ ...item, row: index + 1 })), issues: [], totalWeight: sumImportWeight(parsed) };
    });
  const { rows: parsed, issues: excluded, totalWeight: total } = inspected;
  if (total > FULL_WEIGHT || (!allowPartial && total !== FULL_WEIGHT)) {
    throw new RequestJsonError(`Combined weights must equal 100%. Current total: ${quantityUnitsToString(total)}%.`, 400);
  }
  const digest = digestOf(parsed.map(({ mint, weight }) => ({ mint, weight })), budgetCents.toString());
  const receipt = await hasReceipt(portfolio, digest);
  if (receipt) return { imported: receipt.imported, repeated: true };
  if (insufficientCash(portfolio, budgetCents)) throw new RequestJsonError('The import budget exceeds your available virtual cash.', 409);
  const resolved = allowPartial
    ? await resolvePartialAssets(parsed, portfolio.portfolioType, excluded)
    : await resolveAssets(parsed, portfolio.portfolioType, true);
  const quotes = await getPortfolioImportQuotes(resolved.map(({ mint }) => mint));
  const orders: PreviewOrder[] = [];
  const rows: AllocationPreview['rows'] = [];
  let remainingCents = budgetCents;
  let expiresAt = Infinity;
  for (const { mint, weight, symbol, row } of resolved) {
    try {
      const quote = requireQuote(quotes.get(mint), row - 1);
      if (portfolio.portfolioType === 'crypto' && quote.symbol.toLowerCase().includes('stock')) {
        throw new RequestJsonError(`Row ${row}: asset does not belong in this demo portfolio.`, 400);
      }
      const allocation = calculateImportAllocation(budgetCents, weight, quote.priceUsdUnits);
      if (!allocation) throw new RequestJsonError(`Row ${row}: the allocation is outside the supported trade size. Check the budget and weight.`, 400);
      const quantity = quantityUnitsToString(allocation.quantity);
      const priceUsd = priceUnitsToUsdString(quote.priceUsdUnits);
      orders.push({
        mint, priceUsd, quantity, name: quote.name, symbol: quote.symbol, dataSource: quote.dataSource,
        quoteTimestamp: quote.quoteTimestamp, roundGrossDown: allocation.roundGrossDown, row,
      });
      expiresAt = Math.min(expiresAt, quote.quoteTimestamp + quoteLifetime);
      remainingCents -= allocation.debitCents;
      rows.push({
        mint, symbol: symbol ?? quote.symbol, weight, priceUsd, quantity,
        allocatedUsd: allocatedUsd(budgetCents, parseQuantityUnits(weight)!),
      });
    } catch (error) {
      if (!(error instanceof RequestJsonError) || !allowPartial) throw error;
      excluded.push({ row, mint, message: error.message.replace(/^Row \d+: /, '') });
    }
  }
  const token: PreviewClaims = {
    portfolioId: portfolio.id, sessionId: portfolio.sessionId, userId: portfolio.userId,
    digest, budgetCents: budgetCents.toString(), expiresAt, orders,
  };
  const preview: AllocationPreview = {
    rows, totalWeight: quantityUnitsToString(total), importableWeight: quantityUnitsToString(sumImportWeight(rows)),
    remainingUsd: centsToUsdString(remainingCents), excluded: excluded.sort((a, b) => a.row - b.row),
    expiresAt: orders.length ? expiresAt : null,
    previewToken: orders.length ? await encode({ token, secret, salt: previewSalt, maxAge: 60 }) : null,
  };
  return preview;
}

async function confirmImport(portfolio: DemoPortfolio, previewToken: string, secret: string) {
  const preview = await decode({ token: previewToken, secret, salt: previewSalt }).catch(() => null) as PreviewClaims | null;
  if (!preview || preview.portfolioId !== portfolio.id || preview.sessionId !== portfolio.sessionId || preview.userId !== portfolio.userId) {
    throw new RequestJsonError('The preview is invalid or expired. Refresh the market prices and review it again.', 409);
  }
  if (await hasReceipt(portfolio, preview.digest)) return { imported: preview.orders.length, repeated: true };
  if (preview.expiresAt <= Date.now()) throw new RequestJsonError('The preview expired. Refresh the market prices and review it again.', 409);
  const orders = preview.orders.map(({ mint, name, symbol, priceUsd, dataSource, quoteTimestamp, quantity, roundGrossDown, row }) => {
    const priceUsdUnits = parseUsdPriceUnits(priceUsd)!;
    const quote: PortfolioQuote = {
      mintAddress: mint, name, symbol, priceUsdUnits, priceUsdCents: priceUnitsToCents(priceUsdUnits),
      legacyPriceAccurate: false, dataSource, quoteTimestamp, stale: false,
      freshnessSeconds: Math.floor((Date.now() - quoteTimestamp) / 1000),
      issuer: null, marketCapUsdCents: null, volume24hUsdCents: null, liquidityUsdCents: null,
    };
    return { mint, quantity, quote, roundGrossDown, row };
  });
  const repeated = await executeImport(portfolio, preview.digest, orders, {
    budgetCents: BigInt(preview.budgetCents), expiresAt: preview.expiresAt,
  });
  return { imported: orders.length, repeated };
}

function validateRows<T>(parse: () => T): T {
  try {
    return parse();
  } catch (error) {
    throw new RequestJsonError((error as Error).message, 400);
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const errorResponse = (error: string, status: number) => NextResponse.json({ error }, { status });
  try {
    const user = await getAuthenticatedUser();
    if (!user) return errorResponse('Sign in to import a demo portfolio.', 401);
    const { id: portfolioId } = await params;
    const portfolio = await getPortfolioById(portfolioId, user.id);
    if (!portfolio) return errorResponse('Portfolio not found.', 404);
    if ((await membership(user.id)).plan !== 'premium') return errorResponse('Premium is required for JSON import.', 403);

    const body = await readRequestJson(request, MAX_IMPORT_CONFIRM_BYTES);
    if (!body || typeof body !== 'object' || !('sessionId' in body)) return errorResponse('Invalid import request.', 400);
    if (body.sessionId !== portfolio.sessionId || portfolio.status !== 'active') {
      return errorResponse('The portfolio changed. Review your import again.', 409);
    }
    const keys = Object.keys(body).length;
    if ('action' in body) {
      const secret = process.env.NEXTAUTH_SECRET;
      if (!secret) return errorResponse('Allocation preview is temporarily unavailable.', 503);
      if (body.action === 'preview' && 'items' in body && 'budgetUsd' in body &&
          (keys === 4 || (keys === 5 && 'allowPartial' in body && typeof body.allowPartial === 'boolean'))) {
        if (Buffer.byteLength(JSON.stringify(body.items)) > MAX_IMPORT_BYTES) return errorResponse('The combined import is too large.', 413);
        return NextResponse.json(await previewImport(portfolio, body.items, body.budgetUsd, secret, 'allowPartial' in body && body.allowPartial === true), {
          headers: { 'Cache-Control': 'private, no-store' },
        });
      }
      if (body.action === 'confirm' && 'previewToken' in body && typeof body.previewToken === 'string' && keys === 3) {
        return NextResponse.json(await confirmImport(portfolio, body.previewToken, secret));
      }
      return errorResponse('Invalid import request.', 400);
    }
    if (!('items' in body) || keys !== 2) return errorResponse('Invalid import request.', 400);
    if (Buffer.byteLength(JSON.stringify(body.items)) > MAX_IMPORT_BYTES) return errorResponse('The import is too large.', 413);
    const parsed = validateRows(() => parsePortfolioImport(body.items, portfolio.portfolioType));
    const resolved = (await resolveAssets(parsed, portfolio.portfolioType)).map(({ mint, quantity }) => ({ mint, quantity }));
    const digest = digestOf(resolved);
    if (await hasReceipt(portfolio, digest)) return NextResponse.json({ imported: resolved.length, repeated: true });
    const quotes = await getPortfolioImportQuotes(resolved.map(({ mint }) => mint));
    const orders = resolved.map((item, index) => ({ ...item, quote: requireQuote(quotes.get(item.mint), index) }));
    const repeated = await executeImport(portfolio, digest, orders);
    return NextResponse.json({ imported: orders.length, repeated });
  } catch (error) {
    if (error instanceof RequestJsonError) return errorResponse(error.message, error.status);
    return errorResponse('The import could not be completed. Try again.', 503);
  }
}
