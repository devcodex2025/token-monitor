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
  grossValueCents,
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
}

export interface MarketOrderResult {
  trade: PortfolioTrade;
  portfolio: DemoPortfolio;
  position: PortfolioPosition | null;
  quote: PortfolioQuote;
  executionPriceCents: bigint;
}

export class PortfolioTradingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PortfolioTradingError';
  }
}

function getTradeByIdempotency(
  portfolioId: string,
  idempotencyKey: string
): PortfolioTrade | null {
  const db = getRawDatabase();
  const row = db.prepare(`
    SELECT id, portfolio_id AS portfolioId, session_id AS sessionId,
      asset_mint AS assetMint, asset_name AS assetName,
      asset_symbol AS assetSymbol, side, order_type AS orderType,
      quantity_units AS quantityUnits,
      execution_price_cents AS executionPriceCents,
      gross_value_cents AS grossValueCents,
      trading_fee_cents AS tradingFeeCents,
      slippage_cents AS slippageCents,
      net_value_cents AS netValueCents,
      realized_pnl_cents AS realizedPnlCents,
      data_source AS dataSource, quote_timestamp AS quoteTimestamp,
      idempotency_key AS idempotencyKey, executed_at AS executedAt
    FROM demo_portfolio_trades
    WHERE portfolio_id = ? AND idempotency_key = ?
  `).get(portfolioId, idempotencyKey) as PortfolioTrade | undefined;
  return row || null;
}

function getPosition(
  portfolioId: string,
  sessionId: string,
  assetMint: string
): PortfolioPosition | null {
  const db = getRawDatabase();
  const row = db.prepare(`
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
    WHERE portfolio_id = ? AND session_id = ? AND asset_mint = ?
  `).get(portfolioId, sessionId, assetMint) as PortfolioPosition | undefined;
  return row || null;
}

export async function executeMarketOrder(
  request: MarketOrderRequest
): Promise<MarketOrderResult> {
  const portfolio = getPortfolioById(
    request.portfolioId,
    request.userId
  );
  if (!portfolio) {
    throw new PortfolioTradingError('Portfolio not found or access denied');
  }
  if (portfolio.status !== 'active') {
    throw new PortfolioTradingError('Portfolio is not active');
  }

  const existingTrade = getTradeByIdempotency(
    portfolio.id,
    request.idempotencyKey
  );
  if (existingTrade) {
    const quote = await getPortfolioQuote(request.assetMint);
    if (!quote) {
      throw new PortfolioTradingError(
        'The original trade exists, but current market quote data is unavailable'
      );
    }
    const position = getPosition(
      portfolio.id,
      portfolio.sessionId,
      request.assetMint
    );
    return {
      trade: existingTrade,
      portfolio: getPortfolioById(portfolio.id, request.userId)!,
      position,
      quote,
      executionPriceCents: BigInt(existingTrade.executionPriceCents),
    };
  }

  const quantityUnits =
    request.quantityUnits ??
    (request.quantityText
      ? parseQuantityUnits(request.quantityText)
      : null);
  if (quantityUnits === null || quantityUnits === undefined || quantityUnits <= 0n) {
    throw new PortfolioTradingError('Quantity must be greater than zero');
  }

  const quote = await getPortfolioQuote(request.assetMint);
  if (!quote) {
    throw new PortfolioTradingError(
      'A fresh market quote is unavailable for this asset'
    );
  }
  if (quote.stale) {
    throw new PortfolioTradingError(
      'The market quote is stale and cannot be used for execution'
    );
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
  const slippageCents = calculateSlippageCents(
    grossValueCents(quantityUnits, quote.priceUsdCents),
    slippageBps
  );

  let executionPriceCents =
    request.side === 'buy'
      ? quote.priceUsdCents +
        (quote.priceUsdCents * slippageBps + 5000n) / 10000n
      : quote.priceUsdCents -
        (quote.priceUsdCents * slippageBps + 5000n) / 10000n;
  if (executionPriceCents <= 0n) {
    executionPriceCents = quote.priceUsdCents;
  }
  const grossValue = grossValueCents(quantityUnits, executionPriceCents);
  const feeCents = calculateFeeCents(grossValue, feeBps);

  const db = getRawDatabase();
  const now = Date.now();
  const tradeId = crypto.randomUUID();
  const positionId = crypto.randomUUID();

  const result = db.transaction(() => {
    const lockedPortfolio = getPortfolioById(
      portfolio.id,
      request.userId
    );
    if (!lockedPortfolio) {
      throw new PortfolioTradingError('Portfolio access denied');
    }
    const duplicate = getTradeByIdempotency(
      lockedPortfolio.id,
      request.idempotencyKey
    );
    if (duplicate) {
      return {
        trade: duplicate,
        position: getPosition(
          lockedPortfolio.id,
          lockedPortfolio.sessionId,
          request.assetMint
        ),
      };
    }

    const position = getPosition(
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
        const nextCost = existingCost + grossValue + feeCents;
        const averageEntry =
          (nextCost * QUANTITY_SCALE + nextQuantity / 2n) /
          nextQuantity;
        db.prepare(`
          UPDATE demo_portfolio_positions
          SET quantity_units = ?,
            average_entry_price_cents = ?,
            cost_basis_cents = ?,
            last_trade_at = ?,
            updated_at = ?
          WHERE id = ?
        `).run(
          nextQuantity.toString(),
          averageEntry.toString(),
          nextCost.toString(),
          now,
          now,
          position.id
        );
        nextPosition = getPosition(
          lockedPortfolio.id,
          lockedPortfolio.sessionId,
          quote.mintAddress
        )!;
      } else {
        const costBasis = grossValue + feeCents;
        db.prepare(`
          INSERT INTO demo_portfolio_positions (
            id, portfolio_id, session_id, asset_mint,
            asset_name, asset_symbol, asset_issuer,
            quantity_units, average_entry_price_cents,
            cost_basis_cents, realized_pnl_cents,
            first_purchase_at, last_trade_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '0', ?, ?, ?)
        `).run(
          positionId,
          lockedPortfolio.id,
          lockedPortfolio.sessionId,
          quote.mintAddress,
          quote.name,
          quote.symbol,
          quote.issuer,
          quantityUnits.toString(),
          executionPriceCents.toString(),
          costBasis.toString(),
          now,
          now,
          now
        );
        nextPosition = getPosition(
          lockedPortfolio.id,
          lockedPortfolio.sessionId,
          quote.mintAddress
        )!;
      }
      netValueCents = totalCost;
    } else {
      if (!position) {
        throw new PortfolioTradingError('No existing position for this asset');
      }
      const existingQuantity = BigInt(position.quantityUnits);
      const reservedRows = db.prepare(`
        SELECT COALESCE(SUM(CAST(reserved_quantity_units AS INTEGER)), 0) AS reserved
        FROM demo_portfolio_orders
        WHERE portfolio_id = ? AND session_id = ?
          AND side = 'sell'
          AND status IN ('pending', 'partially_filled')
          AND asset_mint = ?
      `).get(
        lockedPortfolio.id,
        lockedPortfolio.sessionId,
        quote.mintAddress
      ) as { reserved: number };
      const reservedQuantity =
        BigInt(reservedRows?.reserved?.toString() || '0');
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
        db.prepare(`
          DELETE FROM demo_portfolio_positions
          WHERE id = ?
        `).run(position.id);
        nextPosition = null;
      } else {
        const remainingAverage =
          (remainingCost * QUANTITY_SCALE + remainingQuantity / 2n) /
          remainingQuantity;
        db.prepare(`
          UPDATE demo_portfolio_positions
          SET quantity_units = ?,
            average_entry_price_cents = ?,
            cost_basis_cents = ?,
            realized_pnl_cents = realized_pnl_cents + ?,
            last_trade_at = ?,
            updated_at = ?
          WHERE id = ?
        `).run(
          remainingQuantity.toString(),
          remainingAverage.toString(),
          remainingCost.toString(),
          realizedPnlCents.toString(),
          now,
          now,
          position.id
        );
        nextPosition = getPosition(
          lockedPortfolio.id,
          lockedPortfolio.sessionId,
          quote.mintAddress
        )!;
      }
    }

    db.prepare(`
      UPDATE demo_portfolios
      SET cash_balance_cents = ?,
        updated_at = ?
      WHERE id = ?
    `).run(nextCashCents.toString(), now, lockedPortfolio.id);

    db.prepare(`
      INSERT INTO demo_portfolio_trades (
        id, portfolio_id, session_id, asset_mint,
        asset_name, asset_symbol, side, order_type,
        quantity_units, execution_price_cents,
        gross_value_cents, trading_fee_cents, slippage_cents,
        net_value_cents, realized_pnl_cents,
        data_source, quote_timestamp, idempotency_key, executed_at
      ) VALUES (
        ?, ?, ?, ?, ?, ?, ?, 'market', ?, ?, ?, ?, ?, ?, ?,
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
      quantityUnits.toString(),
      executionPriceCents.toString(),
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

    db.prepare(`
      INSERT INTO demo_portfolio_ledger (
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

    db.prepare(`
      INSERT INTO demo_portfolio_events (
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

    return {
      trade: getTradeByIdempotency(
        lockedPortfolio.id,
        request.idempotencyKey
      )!,
      position: nextPosition,
    };
  })();

  return {
    trade: result.trade,
    portfolio: getPortfolioById(
      portfolio.id,
      request.userId
    )!,
    position: result.position,
    quote,
    executionPriceCents,
  };
}
