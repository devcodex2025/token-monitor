import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/getAuthenticatedUser';
import { getPortfolioById, getRawDatabase } from '@/lib/portfolioDb';
import {
  grossValueCents,
  parseQuantityUnits,
  parseUsdToCents,
} from '@/lib/portfolioAccounting';
import crypto from 'node:crypto';
import { getPortfolioQuote } from '@/lib/portfolioQuotes';
import {
  executeMarketOrder,
  PortfolioTradingError,
} from '@/lib/portfolioTrading';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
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
  const status =
    request.nextUrl.searchParams.get('status') || 'all';
  const limit = Math.min(
    100,
    Math.max(1, Number(request.nextUrl.searchParams.get('limit') || 50))
  );
  let sql = `
    SELECT id, portfolio_id AS portfolioId, session_id AS sessionId,
      asset_mint AS assetMint, asset_name AS assetName,
      asset_symbol AS assetSymbol, side, order_type AS orderType,
      quantity_units AS quantityUnits, limit_price_cents AS limitPriceCents,
      stop_price_cents AS stopPriceCents,
      reserved_cash_cents AS reservedCashCents,
      reserved_quantity_units AS reservedQuantityUnits,
      status, expires_at AS expiresAt, created_at AS createdAt,
      updated_at AS updatedAt, idempotency_key AS idempotencyKey,
      rejection_reason AS rejectionReason
    FROM demo_portfolio_orders
    WHERE portfolio_id = ?
  `;
  const args: Array<string | number> = [portfolio.id];
  if (status !== 'all') {
    sql += ' AND status = ?';
    args.push(status);
  }
  sql += ' ORDER BY created_at DESC LIMIT ?';
  args.push(limit);
  const orders = getRawDatabase().prepare(sql).all(...args);
  return NextResponse.json({ orders });
}

export async function POST(
  request: NextRequest,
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
  try {
    const body = await request.json();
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
    if (!idempotencyKey || idempotencyKey.length > 128) {
      return NextResponse.json(
        { error: 'A 1–128 character idempotencyKey is required' },
        { status: 400 }
      );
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
      const rawLimit =
        body?.limitPriceUsd ?? body?.limitPriceCents;
      const rawStop =
        body?.stopPriceUsd ?? body?.stopPriceCents;
      const limitPriceCents =
        orderType === 'limit'
          ? typeof rawLimit === 'string'
            ? parseUsdToCents(rawLimit)
            : typeof rawLimit === 'number'
              ? BigInt(Math.round(rawLimit * 100))
              : null
          : null;
      const stopPriceCents =
        orderType === 'stop_loss' || orderType === 'take_profit'
          ? typeof rawStop === 'string'
            ? parseUsdToCents(rawStop)
            : typeof rawStop === 'number'
              ? BigInt(Math.round(rawStop * 100))
              : null
          : null;
      if (orderType === 'limit' && (!limitPriceCents || limitPriceCents <= 0n)) {
        return NextResponse.json(
          { error: 'A positive limit price is required' },
          { status: 400 }
        );
      }
      if (
        (orderType === 'stop_loss' || orderType === 'take_profit') &&
        (!stopPriceCents || stopPriceCents <= 0n)
      ) {
        return NextResponse.json(
          { error: 'A positive stop/take-profit price is required' },
          { status: 400 }
        );
      }
      const db = getRawDatabase();
      const duplicate = db.prepare(`
        SELECT id FROM demo_portfolio_orders
        WHERE portfolio_id = ? AND idempotency_key = ?
      `).get(portfolio.id, idempotencyKey);
      if (duplicate) {
        return NextResponse.json({
          duplicate: true,
          orderId: (duplicate as { id: string }).id,
        });
      }

      let reservedCashCents = 0n;
      let reservedQuantityUnits = 0n;
      if (side === 'buy' && limitPriceCents) {
        reservedCashCents =
          grossValueCents(quantityUnits, limitPriceCents) +
          grossValueCents(quantityUnits, limitPriceCents) * 10n / 10000n;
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
        const position = db.prepare(`
          SELECT quantity_units AS quantityUnits
          FROM demo_portfolio_positions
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
        const reservedRows = db.prepare(`
          SELECT reserved_quantity_units AS quantityUnits
          FROM demo_portfolio_orders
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
      db.transaction(() => {
        db.prepare(`
          INSERT INTO demo_portfolio_orders (
            id, portfolio_id, session_id, asset_mint,
            asset_name, asset_symbol, side, order_type,
            quantity_units, limit_price_cents, stop_price_cents,
            reserved_cash_cents, reserved_quantity_units,
            status, expires_at, created_at, updated_at,
            idempotency_key, rejection_reason
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, NULL)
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
          reservedCashCents.toString(),
          reservedQuantityUnits.toString(),
          expiresAt,
          now,
          now,
          idempotencyKey
        );
        if (reservedCashCents > 0n) {
          db.prepare(`
            UPDATE demo_portfolios
            SET reserved_cash_cents = CAST(reserved_cash_cents AS INTEGER) + ?,
              updated_at = ?
            WHERE id = ?
          `).run(reservedCashCents.toString(), now, portfolio.id);
        }
        db.prepare(`
          INSERT INTO demo_portfolio_events (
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
      })();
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
        executionPriceCents: result.trade.executionPriceCents,
        grossValueCents: result.trade.grossValueCents,
        tradingFeeCents: result.trade.tradingFeeCents,
        slippageCents: result.trade.slippageCents,
        netValueCents: result.trade.netValueCents,
      },
      position: result.position,
      quote: {
        mintAddress: result.quote.mintAddress,
        priceUsdCents: result.quote.priceUsdCents.toString(),
        dataSource: result.quote.dataSource,
        quoteTimestamp: result.quote.quoteTimestamp,
      },
      executionPriceCents: result.executionPriceCents.toString(),
    });
  } catch (error) {
    const status =
      error instanceof PortfolioTradingError ? 409 : 400;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Unable to execute simulated market order',
      },
      { status }
    );
  }
}
