import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { encode } from 'next-auth/jwt';
import { upsertAuthUser } from '../lib/authDb';
import { createOrGetPortfolio, getRawDatabase } from '../lib/portfolioDb';
import { localDatabase } from './localDatabase';
import { withNextRequestContext } from './nextRequestContext';

test('trade history paginates only the owned filtered records', async (t) => {
  if (!process.env.TEST_DATABASE_URL) throw new Error('Run with release/local_postgres.py');
  t.after(await localDatabase());
  const origin = 'http://localhost:3100';
  const secret = 'trade-history-local-fixture';
  Object.assign(process.env, { NEXTAUTH_URL: origin, NEXTAUTH_SECRET: secret });
  const require = createRequire(import.meta.url);
  const { NextRequest } = require('next/server') as typeof import('next/server');
  const { GET } = require('../app/api/demo-portfolios/[id]/trades/route.ts') as typeof import('../app/api/demo-portfolios/[id]/trades/route');
  const alice = await upsertAuthUser({ provider: 'google', providerSubject: 'history-alice' });
  const bob = await upsertAuthUser({ provider: 'google', providerSubject: 'history-bob' });
  const portfolio = await createOrGetPortfolio({ userId: alice.id, portfolioType: 'crypto', startingCapitalCents: 100000n });
  const tokens = new Map(await Promise.all([alice, bob].map(async user => [user.id, await encode({ secret, token: { id: user.id } })] as const)));
  // Synthetic history fixtures only: no provider calls or execution/accounting assertions.
  for (let index = 0; index < 5; index++) {
    await getRawDatabase().prepare(`INSERT INTO token_monitor.demo_portfolio_trades (
      id, portfolio_id, session_id, asset_mint, asset_name, asset_symbol, side, order_type,
      quantity_units, execution_price_cents, execution_price_units, gross_value_cents,
      trading_fee_cents, slippage_cents, net_value_cents, realized_pnl_cents,
      data_source, quote_timestamp, idempotency_key, executed_at
    ) VALUES (?, ?, ?, 'fixture-mint', 'Fixture', 'FIX', ?, 'market', '100000000', '100',
      '1000000000000', '100', '0', '0', '100', NULL, 'offline fixture', ?, ?, ?)`)
      .run(`history-${index}`, portfolio.id, portfolio.sessionId, index < 3 ? 'buy' : 'sell', 1000, `history-${index}`, 1000);
  }
  async function call(query = '', userId = alice.id) {
    const headers = new Headers();
    if (userId) headers.set('cookie', `next-auth.session-token=${tokens.get(userId)}`);
    const request = new NextRequest(`${origin}/api/demo-portfolios/${portfolio.id}/trades${query}`, { headers });
    return withNextRequestContext(request, () => GET(request, { params: Promise.resolve({ id: portfolio.id }) }));
  }
  await t.test('buy and sell totals match the applied filter', async () => {
    for (const [side, total] of [['buy', 3], ['sell', 2]] as const) {
      const response = await call(`?side=${side}&limit=2`);
      assert.equal(response.status, 200);
      const body = await response.json();
      assert.deepEqual(body.pagination, { page: 1, limit: 2, total, totalPages: Math.ceil(total / 2) });
      assert.ok(body.trades.every((trade: { side: string }) => trade.side === side));
    }
  });
  await t.test('equal timestamps use insertion sequence for deterministic pages', async () => {
    const first = await (await call('?limit=2')).json();
    const second = await (await call('?limit=2&page=2')).json();
    const last = await (await call('?limit=2&page=3')).json();
    assert.deepEqual([...first.trades, ...second.trades, ...last.trades].map(row => row.id),
      ['history-4', 'history-3', 'history-2', 'history-1', 'history-0']);
    assert.deepEqual((await (await call('?page=10')).json()).trades, []);
  });
  await t.test('invalid numbers and side are client errors', async () => {
    for (const query of ['?page=NaN', '?page=Infinity', '?page=1.5', '?page=-1', '?page=0',
      '?page=9007199254740991&limit=200', '?limit=no', '?limit=Infinity', '?limit=1.5', '?limit=0', '?side=other']) {
      const response = await call(query);
      assert.equal(response.status, 400, query);
    }
  });
  await t.test('defaults, all-side filter and upper limit remain compatible', async () => {
    assert.deepEqual((await (await call()).json()).pagination, { page: 1, limit: 50, total: 5, totalPages: 1 });
    assert.deepEqual((await (await call('?side=all&limit=999')).json()).pagination, { page: 1, limit: 200, total: 5, totalPages: 1 });
  });
  await t.test('authentication and owner checks precede query validation', async () => {
    assert.equal((await call('?page=no', '')).status, 401);
    assert.equal((await call('?page=no', bob.id)).status, 404);
  });
});
