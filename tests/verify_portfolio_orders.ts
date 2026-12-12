import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import axios from 'axios';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'token-monitor-orders-'));
process.chdir(dir);
process.env.COINGECKO_PRO_API_KEY = 'test-key';
const mint = 'So11111111111111111111111111111111111111112';
const originalGet = axios.get;
let providerPrice = 100;
axios.get = (async (url: string) => {
  if (url.includes('/simple/token_price/')) return { data: { [mint]: { usd: providerPrice } } };
  if (url.includes('/tokens/multi/')) return { data: { data: [{ id: mint, type: 'token', attributes: { address: mint, name: 'Solana', symbol: 'SOL', price_usd: String(providerPrice) } }], included: [] } };
  throw new Error('Unexpected request');
}) as typeof axios.get;
const { createOrGetPortfolio, getRawDatabase, getPortfolioById } = await import('../lib/portfolioDb');
const { executeMarketOrder } = await import('../lib/portfolioTrading');
const { processPendingPortfolioOrders } = await import('../lib/portfolioOrderProcessor');
const portfolio = createOrGetPortfolio({ userId: 'alice', portfolioType: 'crypto', startingCapitalCents: 100000n });
const quote = { mintAddress: mint, name: 'Solana', symbol: 'SOL', issuer: null, priceUsdCents: 10000n, priceUsdUnits: 100_000_000_000_000n, legacyPriceAccurate: true, marketCapUsdCents: null, volume24hUsdCents: null, liquidityUsdCents: null, dataSource: 'test', quoteTimestamp: Date.now(), stale: false, freshnessSeconds: 0 };
try {
  const buy = { portfolioId: portfolio.id, userId: 'alice', side: 'buy' as const, quantityUnits: 100_000_000n, assetMint: mint, idempotencyKey: 'buy-1', quoteOverride: quote };
  await assert.rejects(() => executeMarketOrder({ ...buy, quantityUnits: 1n, idempotencyKey: 'too-small' }), /minimum representable cent/);
  const first = await executeMarketOrder(buy);
  const replay = await executeMarketOrder(buy);
  assert.equal(first.trade.id, replay.trade.id);
  await assert.rejects(() => executeMarketOrder({ ...buy, quantityUnits: 200_000_000n }), /Idempotency key/);
  const db = getRawDatabase(); const now = Date.now();
  db.prepare(`INSERT INTO demo_portfolio_orders (id, portfolio_id, session_id, asset_mint, asset_name, asset_symbol, side, order_type, quantity_units, limit_price_cents, stop_price_cents, reserved_cash_cents, reserved_quantity_units, status, expires_at, created_at, updated_at, idempotency_key, rejection_reason)
    VALUES (?, ?, ?, ?, 'Solana', 'SOL', 'sell', 'limit', '100000000', '9000', NULL, '0', '100000000', 'pending', NULL, ?, ?, 'sell-limit', NULL)`).run('order-1', portfolio.id, portfolio.sessionId, mint, now, now);
  const denied = await processPendingPortfolioOrders(100, 'bob');
  assert.equal(denied.processed, 0);
  const results = await Promise.all([processPendingPortfolioOrders(100, 'alice'), processPendingPortfolioOrders(100, 'alice')]);
  assert.equal(results.reduce((sum, result) => sum + result.filled, 0), 1);
  const order = db.prepare('SELECT status FROM demo_portfolio_orders WHERE id = ?').get('order-1') as { status: string };
  assert.equal(order.status, 'filled');
  const trades = db.prepare('SELECT order_type AS type FROM demo_portfolio_trades WHERE portfolio_id = ? ORDER BY rowid').all(portfolio.id) as Array<{ type: string }>;
  assert.deepEqual(trades.map((trade) => trade.type), ['market', 'limit']);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM demo_portfolio_positions WHERE portfolio_id = ?').get(portfolio.id) as { count: number }).count, 0);
  const lowQuote = { ...quote, priceUsdCents: 0n, priceUsdUnits: 10_000_000n, legacyPriceAccurate: false, quoteTimestamp: Date.now() };
  const lowBuy = await executeMarketOrder({ ...buy, quantityUnits: 100_000_000_000_000n, idempotencyKey: 'small-price-buy', quoteOverride: lowQuote });
  assert.equal(lowBuy.trade.executionPriceUnits, '10020000');
  assert.equal(lowBuy.trade.executionPriceCents, '0');
  assert.equal(lowBuy.trade.grossValueCents, '1002');
  assert.equal(lowBuy.position?.averageEntryPriceUnits, '10030000');
  const lowOrderId = 'small-price-limit';
  db.prepare(`INSERT INTO demo_portfolio_orders (id, portfolio_id, session_id, asset_mint, asset_name, asset_symbol, side, order_type, quantity_units, limit_price_cents, limit_price_units, reserved_cash_cents, reserved_quantity_units, status, created_at, updated_at, idempotency_key)
    VALUES (?, ?, ?, ?, 'Solana', 'SOL', 'sell', 'limit', '50000000000000', '0', '9000000', '0', '50000000000000', 'pending', ?, ?, ?)`).run(lowOrderId, portfolio.id, portfolio.sessionId, mint, now, now, lowOrderId);
  const { clearCoinGeckoCache } = await import('../lib/coingecko');
  clearCoinGeckoCache(); providerPrice = 0.00001;
  assert.equal((await processPendingPortfolioOrders(100, 'alice')).filled, 1);
  const lowTrade = db.prepare(`SELECT execution_price_units AS price, gross_value_cents AS gross FROM demo_portfolio_trades WHERE idempotency_key = ?`).get(`pending-${lowOrderId}`) as { price: string; gross: string };
  assert.equal(lowTrade.price, '9980000');
  assert.equal(lowTrade.gross, '499');
  assert.equal(getPortfolioById(portfolio.id, 'bob'), null);
  console.log('Portfolio idempotency, ownership and atomic concurrent pending-order checks passed');
} finally { axios.get = originalGet; fs.rmSync(dir, { recursive: true, force: true }); }
