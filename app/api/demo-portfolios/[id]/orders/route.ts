import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/getAuthenticatedUser';
import { getPortfolioById, getRawDatabase } from '@/lib/portfolioDb';
import {
  grossValueCentsFromPriceUnits,
  parseQuantityUnits,
  parseUsdPriceUnits,
  priceUnitsToCents,
  priceUnitsToUsdString,
  legacyPriceCents,
  PRICE_UNITS_PER_CENT,
} from '@/lib/portfolioAccounting';
import crypto from 'node:crypto';
import { checkPortfolioAsset } from '@/lib/portfolioAssets';
import { getPortfolioQuote } from '@/lib/portfolioQuotes';
import { readRequestJson, RequestJsonError } from '@/lib/requestJson';
import { safeErrorDetails } from '@/lib/safeError';
import {
  executeMarketOrder,
  PortfolioTradingError,
} from '@/lib/portfolioTrading';

export const dynamic = 'force-dynamic';

function unavailable(error: unknown) {
  console.error('Demo order request failed:', safeErrorDetails(error));
  return NextResponse.json({ error: 'Demo orders are temporarily unavailable.' }, {
    status: 503, headers: { 'Cache-Control': 'private, no-store' },
  });
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    const { id: portfolioId } = await params;
    const portfolio = await getPortfolioById(portfolioId, user.id);
    if (!portfolio) {
      return NextResponse.json({ error: 'Portfolio not found' }, { status: 404 });
    }
    const status =
      request.nextUrl.searchParams.get('status') || 'all';
    const limit = Math.min(
      100,
      Math.max(1, Number(request.nextUrl.searchParams.get('limit') || 50))
    );
    let sql = `
      SELECT id, portfolio_id AS "portfolioId", session_id AS "sessionId",
        asset_mint AS "assetMint", asset_name AS "assetName",
        asset_symbol AS "assetSymbol", side, order_type AS "orderType",
        quantity_units AS "quantityUnits", limit_price_cents AS "limitPriceCents",
        stop_price_cents AS "stopPriceCents",
        limit_price_units AS "limitPriceUnits", stop_price_units AS "stopPriceUnits",
        reserved_cash_cents AS "reservedCashCents",
        reserved_quantity_units AS "reservedQuantityUnits",
        status, expires_at AS "expiresAt", created_at AS "createdAt",
        updated_at AS "updatedAt", idempotency_key AS "idempotencyKey",
        rejection_reason AS "rejectionReason"
      FROM token_monitor.demo_portfolio_orders
      WHERE portfolio_id = ?
    `;
    const args: Array<string | number> = [portfolio.id];
    if (status !== 'all') {
      sql += ' AND status = ?';
      args.push(status);
    }
    sql += ' ORDER BY created_at DESC LIMIT ?';
    args.push(limit);
    const rows = await getRawDatabase().prepare(sql).all(...args) as Array<Record<string, unknown>>;
    const orders = rows.map((row) => {
      const limit = typeof row.limitPriceUnits === 'string' ? BigInt(row.limitPriceUnits) : typeof row.limitPriceCents === 'string' ? BigInt(row.limitPriceCents) * PRICE_UNITS_PER_CENT : null;
      const stop = typeof row.stopPriceUnits === 'string' ? BigInt(row.stopPriceUnits) : typeof row.stopPriceCents === 'string' ? BigInt(row.stopPriceCents) * PRICE_UNITS_PER_CENT : null;
      return { ...row, limitPriceCents: limit === null ? null : legacyPriceCents(limit), stopPriceCents: stop === null ? null : legacyPriceCents(stop), limitPriceUsd: limit === null ? null : priceUnitsToUsdString(limit), stopPriceUsd: stop === null ? null : priceUnitsToUsdString(stop) };
    });
    return NextResponse.json({ orders });
  } catch (error) {
    return unavailable(error);
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    const { id: portfolioId } = await params;
    const portfolio = await getPortfolioById(portfolioId, user.id);
    if (!portfolio) {
      return NextResponse.json({ error: 'Portfolio not found' }, { status: 404 });
    }
    const payload = await readRequestJson(request, 4096);
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return NextResponse.json({ error: 'A JSON object is required' }, { status: 400 });
    }
    const body = payload as Record<string, unknown>;
    const orderType =
      typeof body?.orderType === 'string'
        ? body.orderType
        : 'market';
    const side =
      body?.side === 'buy' || body?.side === 'sell'
        ? body.side
        : null;
    if (!side) {
      return NextResponse.json(
        { error: 'side must be buy or sell' },
        { status: 400 }
      );
    }
    const quantityUnits =
      typeof body?.quantityUnits === 'string'
        ? parseQuantityUnits(body.quantityUnits)
        : typeof body?.quantity === 'string' ||
          typeof body?.quantity === 'number'
          ? parseQuantityUnits(body.quantity)
          : null;
    if (!quantityUnits || quantityUnits <= 0n) {
      return NextResponse.json(
        { error: 'quantity must be greater than zero' },
        { status: 400 }
      );
    }
    const assetMint =
      typeof body?.assetMint === 'string' ? body.assetMint.trim() : '';
    if (!assetMint) {
      return NextResponse.json(
        { error: 'assetMint is required' },
        { status: 400 }
      );
    }
    const idempotencyKey =
      typeof body?.idempotencyKey === 'string'
        ? body.idempotencyKey.trim()
        : '';
    if (!idempotencyKey || idempotencyKey.length > 128 || idempotencyKey.startsWith('json-import:')) {
      return NextResponse.json(
        { error: 'A 1–128 character idempotencyKey is required' },
        { status: 400 }
      );
    }
    try {
      const reason = await checkPortfolioAsset(portfolio.portfolioType, assetMint);
      if (reason) return NextResponse.json({ error: reason }, { status: 400 });
    } catch {
      return NextResponse.json({ error: 'Verified stock registry is unavailable; asset classification cannot be checked' }, { status: 503 });
    }
    if ((orderType === 'stop_loss' || orderType === 'take_profit') && side !== 'sell') {
      return NextResponse.json({ error: 'Stop-loss and take-profit orders require a sell side' }, { status: 400 });
    }
    if (orderType !== 'market') {
      const quote = await getPortfolioQuote(assetMint);
      if (!quote || quote.stale) {
        throw new PortfolioTradingError(
          'A fresh market quote is required before creating a pending order'
        );
      }
      if (
        orderType !== 'limit' &&
        orderType !== 'stop_loss' &&
        orderType !== 'take_profit'
      ) {
        return NextResponse.json(
          { error: 'Unsupported orderType' },
          { status: 400 }
        );
      }
      const parsePrice = (usd: unknown, cents: unknown): bigint | null => {
        if (typeof usd === 'string' || typeof usd === 'number') return parseUsdPriceUnits(usd);
        if ((typeof cents === 'string' && /^\d+$/.test(cents)) || (typeof cents === 'number' && Number.isSafeInteger(cents) && cents >= 0)) return BigInt(cents) * PRICE_UNITS_PER_CENT;
        return null;
      };
      const limitPriceUnits = orderType === 'limit' ? parsePrice(body?.limitPriceUsd, body?.limitPriceCents) : null;
      const stopPriceUnits = orderType === 'stop_loss' || orderType === 'take_profit' ? parsePrice(body?.stopPriceUsd, body?.stopPriceCents) : null;
      if (orderType === 'limit' && (!limitPriceUnits || limitPriceUnits <= 0n)) return NextResponse.json({ error: 'A positive limit price with up to 12 decimal places is required' }, { status: 400 });
      if ((orderType === 'stop_loss' || orderType === 'take_profit') && (!stopPriceUnits || stopPriceUnits <= 0n)) return NextResponse.json({ error: 'A positive stop/take-profit price with up to 12 decimal places is required' }, { status: 400 });
      const limitPriceCents = limitPriceUnits === null ? null : priceUnitsToCents(limitPriceUnits);
      const stopPriceCents = stopPriceUnits === null ? null : priceUnitsToCents(stopPriceUnits);
      const db = getRawDatabase();
      const duplicate = await db.prepare(`
        SELECT id, asset_mint AS "assetMint", side, order_type AS "orderType", quantity_units AS "quantityUnits",
          limit_price_units AS "limitPriceUnits", stop_price_units AS "stopPriceUnits",
          limit_price_cents AS "limitPriceCents", stop_price_cents AS "stopPriceCents"
        FROM token_monitor.demo_portfolio_orders WHERE portfolio_id = ? AND idempotency_key = ?
      `).get(portfolio.id, idempotencyKey);
      if (duplicate) {
        const existing = duplicate as { id: string; assetMint: string; side: string; orderType: string; quantityUnits: string; limitPriceUnits: string | null; stopPriceUnits: string | null; limitPriceCents: string | null; stopPriceCents: string | null };
        const priorLimit = existing.limitPriceUnits ? BigInt(existing.limitPriceUnits) : existing.limitPriceCents === null ? null : BigInt(existing.limitPriceCents) * PRICE_UNITS_PER_CENT;
        const priorStop = existing.stopPriceUnits ? BigInt(existing.stopPriceUnits) : existing.stopPriceCents === null ? null : BigInt(existing.stopPriceCents) * PRICE_UNITS_PER_CENT;
        if (existing.assetMint !== assetMint || existing.side !== side || existing.orderType !== orderType || BigInt(existing.quantityUnits) !== quantityUnits || priorLimit !== limitPriceUnits || priorStop !== stopPriceUnits) {
          return NextResponse.json({ error: 'Idempotency key was already used for a different order' }, { status: 409 });
        }
        return NextResponse.json({ duplicate: true, orderId: existing.id });
      }

      let reservedCashCents = 0n;
      let reservedQuantityUnits = 0n;
      if (side === 'buy' && limitPriceUnits) {
        const gross = grossValueCentsFromPriceUnits(quantityUnits, limitPriceUnits);
        if (gross <= 0n) throw new PortfolioTradingError('Order value is below the minimum representable cent');
        reservedCashCents = gross + (gross * 10n + 9999n) / 10000n;
        const available =
          BigInt(portfolio.cashBalanceCents) -
          BigInt(portfolio.reservedCashCents);
        if (available < reservedCashCents) {
          throw new PortfolioTradingError(
            'Insufficient virtual cash for the limit-order reservation'
          );
        }
      }
      if (side === 'sell') {
        const position = await db.prepare(`
          SELECT quantity_units AS "quantityUnits"
          FROM token_monitor.demo_portfolio_positions
          WHERE portfolio_id = ? AND session_id = ? AND asset_mint = ?
        `).get(
          portfolio.id,
          portfolio.sessionId,
          assetMint
        ) as { quantityUnits: string } | undefined;
        if (!position) {
          throw new PortfolioTradingError('No existing position for this asset');
        }
        const existing = BigInt(position.quantityUnits);
        const reservedRows = await db.prepare(`
          SELECT reserved_quantity_units AS "quantityUnits"
          FROM token_monitor.demo_portfolio_orders
          WHERE portfolio_id = ? AND session_id = ?
            AND asset_mint = ? AND side = 'sell'
            AND status IN ('pending', 'partially_filled')
        `).all(
          portfolio.id,
          portfolio.sessionId,
          assetMint
        ) as Array<{ quantityUnits: string }>;
        let reserved = 0n;
        for (const row of reservedRows) reserved += BigInt(row.quantityUnits);
        if (quantityUnits > existing - reserved) {
          throw new PortfolioTradingError(
            'Exit order quantity exceeds the unreserved position'
          );
        }
        reservedQuantityUnits = quantityUnits;
      }
      const expiresAt =
        typeof body?.expiresAt === 'number'
          ? body.expiresAt
          : typeof body?.expirationHours === 'number'
            ? Date.now() +
              Math.max(1, Math.min(8760, body.expirationHours)) * 60 * 60 * 1000
            : null;
      const orderId = crypto.randomUUID();
      const now = Date.now();
      await db.transaction(async () => {
        const current = await getPortfolioById(portfolio.id, user.id);
        if (!current || current.sessionId !== portfolio.sessionId || current.status !== 'active') throw new PortfolioTradingError('Portfolio session changed; retry the order');
        if (await db.prepare('SELECT 1 FROM token_monitor.demo_portfolio_orders WHERE portfolio_id = ? AND idempotency_key = ?').get(portfolio.id, idempotencyKey)) throw new PortfolioTradingError('Order was already submitted; retry to retrieve it');
        if (reservedCashCents > BigInt(current.cashBalanceCents) - BigInt(current.reservedCashCents)) throw new PortfolioTradingError('Insufficient virtual cash for the limit-order reservation');
        if (side === 'sell') {
          const position = await db.prepare(`SELECT quantity_units AS "quantityUnits" FROM token_monitor.demo_portfolio_positions WHERE portfolio_id = ? AND session_id = ? AND asset_mint = ?`).get(portfolio.id, portfolio.sessionId, assetMint) as { quantityUnits: string } | undefined;
          const rows = await db.prepare(`SELECT reserved_quantity_units AS "quantityUnits" FROM token_monitor.demo_portfolio_orders WHERE portfolio_id = ? AND session_id = ? AND asset_mint = ? AND side = 'sell' AND status IN ('pending', 'partially_filled')`).all(portfolio.id, portfolio.sessionId, assetMint) as Array<{ quantityUnits: string }>;
          const alreadyReserved = rows.reduce((sum, item) => sum + BigInt(item.quantityUnits), 0n);
          if (!position || quantityUnits > BigInt(position.quantityUnits) - alreadyReserved) throw new PortfolioTradingError('Exit order quantity exceeds the unreserved position');
        }
        await db.prepare(`
          INSERT INTO token_monitor.demo_portfolio_orders (
            id, portfolio_id, session_id, asset_mint,
            asset_name, asset_symbol, side, order_type,
            quantity_units, limit_price_cents, stop_price_cents, limit_price_units, stop_price_units,
            reserved_cash_cents, reserved_quantity_units,
            status, expires_at, created_at, updated_at,
            idempotency_key, rejection_reason
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, NULL)
        `).run(
          orderId,
          portfolio.id,
          portfolio.sessionId,
          assetMint,
          quote.name,
          quote.symbol,
          side,
          orderType,
          quantityUnits.toString(),
          limitPriceCents?.toString() || null,
          stopPriceCents?.toString() || null,
          limitPriceUnits?.toString() || null,
          stopPriceUnits?.toString() || null,
          reservedCashCents.toString(),
          reservedQuantityUnits.toString(),
          expiresAt,
          now,
          now,
          idempotencyKey
        );
        if (reservedCashCents > 0n) {
          await db.prepare(`
            UPDATE token_monitor.demo_portfolios
            SET reserved_cash_cents = (reserved_cash_cents::bigint + ?::bigint)::text,
              updated_at = ?
            WHERE id = ?
          `).run(reservedCashCents.toString(), now, portfolio.id);
        }
        await db.prepare(`
          INSERT INTO token_monitor.demo_portfolio_events (
            id, portfolio_id, session_id, event_type,
            asset_mint, title, detail, created_at
          ) VALUES (?, ?, ?, 'limit_order_created', ?, ?, ?, ?)
        `).run(
          crypto.randomUUID(),
          portfolio.id,
          portfolio.sessionId,
          assetMint,
          `${orderType.replace('_', ' ')} order created`,
          `${side} ${quantityUnits.toString()} units`,
          now
        );
      });
      return NextResponse.json({
        demo: true,
        orderId,
        status: 'pending',
        reservedCashCents: reservedCashCents.toString(),
        reservedQuantityUnits: reservedQuantityUnits.toString(),
      }, { status: 201 });
    }
    const result = await executeMarketOrder({
      portfolioId: portfolio.id,
      userId: user.id,
      side,
      quantityUnits,
      assetMint,
      idempotencyKey,
    });
    return NextResponse.json({
      demo: true,
      trade: {
        ...result.trade,
        executionPriceCents: legacyPriceCents(result.executionPriceUnits),
        executionPriceUsd: priceUnitsToUsdString(result.executionPriceUnits),
        grossValueCents: result.trade.grossValueCents,
        tradingFeeCents: result.trade.tradingFeeCents,
        slippageCents: result.trade.slippageCents,
        netValueCents: result.trade.netValueCents,
      },
      position: result.position,
      quote: {
        mintAddress: result.quote.mintAddress,
        priceUsdCents: result.quote.legacyPriceAccurate ? result.quote.priceUsdCents.toString() : null,
        priceUsd: priceUnitsToUsdString(result.quote.priceUsdUnits),
        dataSource: result.quote.dataSource,
        quoteTimestamp: result.quote.quoteTimestamp,
      },
      executionPriceCents: legacyPriceCents(result.executionPriceUnits),
      executionPriceUsd: priceUnitsToUsdString(result.executionPriceUnits),
    });
  } catch (error) {
    if (error instanceof RequestJsonError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof PortfolioTradingError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    return unavailable(error);
  }
}
