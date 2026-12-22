import { limits } from './entitlements';
import crypto from 'node:crypto';
import { getRawDatabase, getPortfolioById } from '@/lib/portfolioDb';
import type {
  DemoPortfolio,
  PortfolioPosition,
  PortfolioTrade,
} from '@/lib/portfolioDb';
import {
  calculateFeeCents,
  calculateSlippageCents,
  grossValueCentsFromPriceUnits,
  averagePriceUnits,
  priceUnitsToCents,
  PRICE_UNITS_PER_CENT,
  MAX_QUANTITY_UNITS,
  parseQuantityUnits,
  quantityUnitsToString,
  QUANTITY_SCALE,
  DEFAULT_FEE_BPS,
  DEFAULT_SLIPPAGE_BPS,
} from '@/lib/portfolioAccounting';
import { getPortfolioQuote } from '@/lib/portfolioQuotes';
import type { PortfolioQuote } from '@/lib/portfolioQuotes';

export interface MarketOrderRequest {
  portfolioId: string;
  userId: string;
  side: 'buy' | 'sell';
  quantityUnits?: bigint;
  quantityText?: string;
  assetMint: string;
  idempotencyKey: string;
  feeBps?: bigint;
  slippageBps?: bigint;
  pendingOrderId?: string;
  quoteOverride?: PortfolioQuote;
  roundGrossDown?: boolean;
}

export interface MarketOrderResult {
  trade: PortfolioTrade;
  portfolio: DemoPortfolio;
  position: PortfolioPosition | null;
  quote: PortfolioQuote;
  executionPriceCents: bigint;
  executionPriceUnits: bigint;
}

export class PortfolioTradingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PortfolioTradingError';
  }
}

async function getTradeByIdempotency(
  portfolioId: string,
  idempotencyKey: string
): Promise<PortfolioTrade | null> {
  const db = getRawDatabase();
  const row = await db.prepare(`
    SELECT id, portfolio_id AS "portfolioId", session_id AS "sessionId",
      asset_mint AS "assetMint", asset_name AS "assetName",
      asset_symbol AS "assetSymbol", side, order_type AS "orderType",
      quantity_units AS "quantityUnits",
      execution_price_cents AS "executionPriceCents",
      execution_price_units AS "executionPriceUnits",
      gross_value_cents AS "grossValueCents",
      trading_fee_cents AS "tradingFeeCents",
      slippage_cents AS "slippageCents",
      net_value_cents AS "netValueCents",
      realized_pnl_cents AS "realizedPnlCents",
      data_source AS "dataSource", quote_timestamp AS "quoteTimestamp",
      idempotency_key AS "idempotencyKey", executed_at AS "executedAt"
    FROM token_monitor.demo_portfolio_trades
    WHERE portfolio_id = ? AND idempotency_key = ?
  `).get(portfolioId, idempotencyKey) as PortfolioTrade | undefined;
  return row || null;
}

async function getPosition(
  portfolioId: string,
  sessionId: string,
  assetMint: string
): Promise<PortfolioPosition | null> {
  const db = getRawDatabase();
  const row = await db.prepare(`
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
    WHERE portfolio_id = ? AND session_id = ? AND asset_mint = ?
  `).get(portfolioId, sessionId, assetMint) as PortfolioPosition | undefined;
  return row || null;
}

export async function executeMarketOrder(
  request: MarketOrderRequest
): Promise<MarketOrderResult> {
  const portfolio = await getPortfolioById(
    request.portfolioId,
    request.userId
  );
  if (!portfolio) {
    throw new PortfolioTradingError('Portfolio not found or access denied');
  }
  if (portfolio.status !== 'active') {
    throw new PortfolioTradingError('Portfolio is not active');
  }

  const quantityUnits = request.quantityUnits ?? (request.quantityText ? parseQuantityUnits(request.quantityText) : null);
  if (quantityUnits === null || quantityUnits === undefined || quantityUnits <= 0n || quantityUnits > MAX_QUANTITY_UNITS) {
    throw new PortfolioTradingError('Quantity must be greater than zero');
  }
  const existingTrade = await getTradeByIdempotency(portfolio.id, request.idempotencyKey);
  if (existingTrade) {
    if (request.pendingOrderId) throw new PortfolioTradingError('Pending order is no longer eligible for execution');
    if (existingTrade.assetMint !== request.assetMint || existingTrade.side !== request.side || BigInt(existingTrade.quantityUnits) !== quantityUnits) {
      throw new PortfolioTradingError('Idempotency key was already used for a different order');
    }
    const existingPriceUnits = existingTrade.executionPriceUnits ? BigInt(existingTrade.executionPriceUnits) : BigInt(existingTrade.executionPriceCents) * PRICE_UNITS_PER_CENT;
    const quote: PortfolioQuote = {
      mintAddress: existingTrade.assetMint, name: existingTrade.assetName, symbol: existingTrade.assetSymbol, issuer: null,
      priceUsdCents: BigInt(existingTrade.executionPriceCents), priceUsdUnits: existingPriceUnits,
      legacyPriceAccurate: existingPriceUnits === BigInt(existingTrade.executionPriceCents) * PRICE_UNITS_PER_CENT, marketCapUsdCents: null, volume24hUsdCents: null,
      liquidityUsdCents: null, dataSource: existingTrade.dataSource, quoteTimestamp: existingTrade.quoteTimestamp,
      stale: Date.now() - existingTrade.quoteTimestamp >= 60_000,
      freshnessSeconds: Math.max(0, Math.floor((Date.now() - existingTrade.quoteTimestamp) / 1000)),
    };
    return { trade: existingTrade, portfolio, position: await getPosition(portfolio.id, portfolio.sessionId, request.assetMint),
      quote, executionPriceCents: BigInt(existingTrade.executionPriceCents), executionPriceUnits: existingPriceUnits };
  }

  const quote = request.quoteOverride || await getPortfolioQuote(request.assetMint);
  if (!quote || quote.mintAddress !== request.assetMint) throw new PortfolioTradingError('A fresh market quote is unavailable for this asset');
  if (quote.stale || Date.now() - quote.quoteTimestamp >= 60_000 || quote.quoteTimestamp > Date.now()) {
    throw new PortfolioTradingError('The market quote is stale and cannot be used for execution');
  }
  if (
    portfolio.portfolioType === 'crypto' &&
    quote.symbol.toLowerCase().includes('stock')
  ) {
    throw new PortfolioTradingError(
      'Tokenized stocks and ETFs cannot be held in the crypto portfolio'
    );
  }

  const feeBps = request.feeBps ?? DEFAULT_FEE_BPS;
  const slippageBps = request.slippageBps ?? DEFAULT_SLIPPAGE_BPS;
  const slippageCents = calculateSlippageCents(grossValueCentsFromPriceUnits(quantityUnits, quote.priceUsdUnits), slippageBps);
  let executionPriceUnits = request.side === 'buy'
    ? quote.priceUsdUnits + (quote.priceUsdUnits * slippageBps + 5000n) / 10000n
    : quote.priceUsdUnits - (quote.priceUsdUnits * slippageBps + 5000n) / 10000n;
  if (executionPriceUnits <= 0n) executionPriceUnits = quote.priceUsdUnits;
  const executionPriceCents = priceUnitsToCents(executionPriceUnits);
  const grossValue = grossValueCentsFromPriceUnits(quantityUnits, executionPriceUnits, request.roundGrossDown ? 'down' : 'nearest');
  if (grossValue <= 0n) throw new PortfolioTradingError('Trade value is below the minimum representable cent');
  const feeCents = calculateFeeCents(grossValue, feeBps);

  const db = getRawDatabase();
  const now = Date.now();
  const tradeId = crypto.randomUUID();
  const positionId = crypto.randomUUID();

  const result = await db.transaction(async () => {
    const lockedPortfolio = await getPortfolioById(
      portfolio.id,
      request.userId
    );
    if (!lockedPortfolio) {
      throw new PortfolioTradingError('Portfolio access denied');
    }
    const duplicate = await getTradeByIdempotency(
      lockedPortfolio.id,
      request.idempotencyKey
    );
    if (duplicate) {
      if (request.pendingOrderId) throw new PortfolioTradingError('Pending order is no longer eligible for execution');
      if (duplicate.assetMint !== request.assetMint || duplicate.side !== request.side || BigInt(duplicate.quantityUnits) !== quantityUnits) throw new PortfolioTradingError('Idempotency key was already used for a different order');
      return {
        trade: duplicate,
        position: await getPosition(
          lockedPortfolio.id,
          lockedPortfolio.sessionId,
          request.assetMint
        ),
      };
    }

    let pendingOrder: { orderType: string; side: string; quantityUnits: string; assetMint: string; reservedCashCents: string; limitPriceCents: string | null; stopPriceCents: string | null; limitPriceUnits: string | null; stopPriceUnits: string | null; expiresAt: number | null } | undefined;
    if (request.pendingOrderId) {
      pendingOrder = await db.prepare(`SELECT order_type AS "orderType", side, quantity_units AS "quantityUnits", asset_mint AS "assetMint",
        reserved_cash_cents AS "reservedCashCents", limit_price_cents AS "limitPriceCents", stop_price_cents AS "stopPriceCents", limit_price_units AS "limitPriceUnits", stop_price_units AS "stopPriceUnits", expires_at AS "expiresAt"
        FROM token_monitor.demo_portfolio_orders WHERE id = ? AND portfolio_id = ? AND session_id = ? AND status = 'pending'`).get(
          request.pendingOrderId, lockedPortfolio.id, lockedPortfolio.sessionId
        ) as typeof pendingOrder;
      if (!pendingOrder || pendingOrder.assetMint !== request.assetMint || pendingOrder.side !== request.side ||
          BigInt(pendingOrder.quantityUnits) !== quantityUnits || (pendingOrder.expiresAt !== null && pendingOrder.expiresAt <= now)) {
        throw new PortfolioTradingError('Pending order is no longer eligible for execution');
      }
      const limit = pendingOrder.limitPriceUnits ? BigInt(pendingOrder.limitPriceUnits) : BigInt(pendingOrder.limitPriceCents || '0') * PRICE_UNITS_PER_CENT;
      const stop = pendingOrder.stopPriceUnits ? BigInt(pendingOrder.stopPriceUnits) : BigInt(pendingOrder.stopPriceCents || '0') * PRICE_UNITS_PER_CENT;
      const matches = pendingOrder.orderType === 'limit' ? (request.side === 'buy' ? executionPriceUnits <= limit : executionPriceUnits >= limit)
        : pendingOrder.orderType === 'stop_loss' ? request.side === 'sell' && executionPriceUnits <= stop
        : pendingOrder.orderType === 'take_profit' ? request.side === 'sell' && executionPriceUnits >= stop : false;
      if (!matches) throw new PortfolioTradingError('Pending order condition is no longer met');
      const reserved = BigInt(pendingOrder.reservedCashCents);
      if (reserved > BigInt(lockedPortfolio.reservedCashCents)) throw new PortfolioTradingError('Invalid reserved cash');
      await db.prepare(`UPDATE token_monitor.demo_portfolios SET reserved_cash_cents = ?, updated_at = ? WHERE id = ?`).run(
        (BigInt(lockedPortfolio.reservedCashCents) - reserved).toString(), now, lockedPortfolio.id);
      lockedPortfolio.reservedCashCents = (BigInt(lockedPortfolio.reservedCashCents) - reserved).toString();
      await db.prepare(`UPDATE token_monitor.demo_portfolio_orders SET status = 'filled', reserved_cash_cents = '0', reserved_quantity_units = '0', updated_at = ? WHERE id = ?`).run(now, request.pendingOrderId);
    }

    const position = await getPosition(
      lockedPortfolio.id,
      lockedPortfolio.sessionId,
      quote.mintAddress
    );

    let nextCashCents = BigInt(lockedPortfolio.cashBalanceCents);
    let nextPosition: PortfolioPosition | null;
    let netValueCents: bigint;
    let realizedPnlCents: bigint | null = null;

    if (request.side === 'buy') {
      const totalCost = grossValue + feeCents;
      const reservedCash = BigInt(lockedPortfolio.reservedCashCents);
      const availableCash = nextCashCents - reservedCash;
      if (availableCash < totalCost) {
        throw new PortfolioTradingError(
          `Insufficient virtual cash. Required $${(
            Number(totalCost) / 100
          ).toFixed(2)}`
        );
      }
      nextCashCents -= totalCost;
      if (position) {
        const existingQuantity = BigInt(position.quantityUnits);
        const existingCost = BigInt(position.costBasisCents);
        const nextQuantity = existingQuantity + quantityUnits;
        if (nextQuantity > MAX_QUANTITY_UNITS) throw new PortfolioTradingError('Position quantity exceeds the supported limit');
        const nextCost = existingCost + grossValue + feeCents;
        const averageEntryUnits = averagePriceUnits(nextCost, nextQuantity);
        const averageEntry = priceUnitsToCents(averageEntryUnits);
        await db.prepare(`
          UPDATE token_monitor.demo_portfolio_positions
          SET quantity_units = ?,
            average_entry_price_cents = ?,
            average_entry_price_units = ?,
            cost_basis_cents = ?,
            last_trade_at = ?,
            updated_at = ?
          WHERE id = ?
        `).run(
          nextQuantity.toString(),
          averageEntry.toString(),
          averageEntryUnits.toString(),
          nextCost.toString(),
          now,
          now,
          position.id
        );
        nextPosition = (await getPosition(
          lockedPortfolio.id,
          lockedPortfolio.sessionId,
          quote.mintAddress
        ))!;
      } else {
        const plan = await limits(request.userId);
        const count = await db.prepare(`SELECT count(*) AS total FROM token_monitor.demo_portfolio_positions
          WHERE portfolio_id = ? AND session_id = ?`).get(lockedPortfolio.id, lockedPortfolio.sessionId) as {total:number};
        if (count.total >= plan.limit) {
          throw new PortfolioTradingError(`${plan.name} allows ${plan.limit} open positions per portfolio. Close a position or change plans.`);
        }
        const costBasis = grossValue + feeCents;
        await db.prepare(`
          INSERT INTO token_monitor.demo_portfolio_positions (
            id, portfolio_id, session_id, asset_mint,
            asset_name, asset_symbol, asset_issuer,
            quantity_units, average_entry_price_cents, average_entry_price_units,
            cost_basis_cents, realized_pnl_cents,
            first_purchase_at, last_trade_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '0', ?, ?, ?)
        `).run(
          positionId,
          lockedPortfolio.id,
          lockedPortfolio.sessionId,
          quote.mintAddress,
          quote.name,
          quote.symbol,
          quote.issuer,
          quantityUnits.toString(),
          priceUnitsToCents(averagePriceUnits(costBasis, quantityUnits)).toString(),
          averagePriceUnits(costBasis, quantityUnits).toString(),
          costBasis.toString(),
          now,
          now,
          now
        );
        nextPosition = (await getPosition(
          lockedPortfolio.id,
          lockedPortfolio.sessionId,
          quote.mintAddress
        ))!;
      }
      netValueCents = totalCost;
    } else {
      if (!position) {
        throw new PortfolioTradingError('No existing position for this asset');
      }
      const existingQuantity = BigInt(position.quantityUnits);
      const reservedRows = await db.prepare(`
        SELECT COALESCE(SUM(CAST(reserved_quantity_units AS BIGINT)), 0) AS reserved
        FROM token_monitor.demo_portfolio_orders
        WHERE portfolio_id = ? AND session_id = ?
          AND side = 'sell'
          AND status IN ('pending', 'partially_filled')
          AND asset_mint = ?
      `).get(
        lockedPortfolio.id,
        lockedPortfolio.sessionId,
        quote.mintAddress
      ) as { reserved: string };
      const reservedQuantity = BigInt(reservedRows.reserved);
      if (quantityUnits > existingQuantity - reservedQuantity) {
        throw new PortfolioTradingError('Cannot sell more assets than the position holds');
      }
      const existingCost = BigInt(position.costBasisCents);
      const soldCost =
        existingQuantity === quantityUnits
          ? existingCost
          : (existingCost * quantityUnits + existingQuantity / 2n) /
            existingQuantity;
      netValueCents = grossValue - feeCents;
      realizedPnlCents =
        netValueCents - soldCost;
      nextCashCents += netValueCents;
      const remainingQuantity = existingQuantity - quantityUnits;
      const remainingCost = existingCost - soldCost;
      if (remainingQuantity === 0n) {
        await db.prepare(`
          DELETE FROM token_monitor.demo_portfolio_positions
          WHERE id = ?
        `).run(position.id);
        nextPosition = null;
      } else {
        const remainingAverageUnits = averagePriceUnits(remainingCost, remainingQuantity);
        const remainingAverage = priceUnitsToCents(remainingAverageUnits);
        await db.prepare(`
          UPDATE token_monitor.demo_portfolio_positions
          SET quantity_units = ?,
            average_entry_price_cents = ?,
            average_entry_price_units = ?,
            cost_basis_cents = ?,
            realized_pnl_cents = (realized_pnl_cents::numeric + ?::numeric)::text,
            last_trade_at = ?,
            updated_at = ?
          WHERE id = ?
        `).run(
          remainingQuantity.toString(),
          remainingAverage.toString(),
          remainingAverageUnits.toString(),
          remainingCost.toString(),
          realizedPnlCents.toString(),
          now,
          now,
          position.id
        );
        nextPosition = (await getPosition(
          lockedPortfolio.id,
          lockedPortfolio.sessionId,
          quote.mintAddress
        ))!;
      }
    }

    await db.prepare(`
      UPDATE token_monitor.demo_portfolios
      SET cash_balance_cents = ?,
        updated_at = ?
      WHERE id = ?
    `).run(nextCashCents.toString(), now, lockedPortfolio.id);

    await db.prepare(`
      INSERT INTO token_monitor.demo_portfolio_trades (
        id, portfolio_id, session_id, asset_mint,
        asset_name, asset_symbol, side, order_type,
        quantity_units, execution_price_cents, execution_price_units,
        gross_value_cents, trading_fee_cents, slippage_cents,
        net_value_cents, realized_pnl_cents,
        data_source, quote_timestamp, idempotency_key, executed_at
      ) VALUES (
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?
      )
    `).run(
      tradeId,
      lockedPortfolio.id,
      lockedPortfolio.sessionId,
      quote.mintAddress,
      quote.name,
      quote.symbol,
      request.side,
      pendingOrder?.orderType || 'market',
      quantityUnits.toString(),
      executionPriceCents.toString(),
      executionPriceUnits.toString(),
      grossValue.toString(),
      feeCents.toString(),
      slippageCents.toString(),
      netValueCents.toString(),
      realizedPnlCents?.toString() || null,
      quote.dataSource,
      quote.quoteTimestamp,
      request.idempotencyKey,
      now
    );

    await db.prepare(`
      INSERT INTO token_monitor.demo_portfolio_ledger (
        id, portfolio_id, session_id, entry_type,
        asset_mint, debit_cash_cents, credit_cash_cents,
        quantity_units, trade_id, memo, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      crypto.randomUUID(),
      lockedPortfolio.id,
      lockedPortfolio.sessionId,
      request.side === 'buy' ? 'asset_purchase' : 'asset_sale',
      quote.mintAddress,
      request.side === 'buy' ? netValueCents.toString() : '0',
      request.side === 'sell' ? netValueCents.toString() : '0',
      quantityUnitsToString(quantityUnits),
      tradeId,
      `${request.side} ${quantityUnitsToString(quantityUnits)} ${quote.symbol}`,
      now
    );

    await db.prepare(`
      INSERT INTO token_monitor.demo_portfolio_events (
        id, portfolio_id, session_id, event_type,
        asset_mint, asset_symbol, title, detail, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      crypto.randomUUID(),
      lockedPortfolio.id,
      lockedPortfolio.sessionId,
      request.side === 'buy' ? 'asset_purchased' : 'asset_sold',
      quote.mintAddress,
      quote.symbol,
      request.side === 'buy'
        ? `Purchased ${quantityUnitsToString(quantityUnits)} ${quote.symbol}`
        : `Sold ${quantityUnitsToString(quantityUnits)} ${quote.symbol}`,
      `Simulated market ${request.side}; data source ${quote.dataSource}`,
      now
    );

    if (pendingOrder) {
      await db.prepare(`INSERT INTO token_monitor.demo_portfolio_events (id, portfolio_id, session_id, event_type, asset_mint, asset_symbol, title, detail, created_at)
        VALUES (?, ?, ?, 'limit_order_executed', ?, ?, ?, ?, ?)`).run(crypto.randomUUID(), lockedPortfolio.id, lockedPortfolio.sessionId,
          quote.mintAddress, quote.symbol, `${pendingOrder.orderType.replace('_', ' ')} order filled`, `Simulated net value ${netValueCents.toString()} cents`, now);
    }
    return {
      trade: (await getTradeByIdempotency(
        lockedPortfolio.id,
        request.idempotencyKey
      ))!,
      position: nextPosition,
    };
  });

  return {
    trade: result.trade,
    portfolio: (await getPortfolioById(
      portfolio.id,
      request.userId
    ))!,
    position: result.position,
    quote,
    executionPriceCents,
    executionPriceUnits,
  };
}
