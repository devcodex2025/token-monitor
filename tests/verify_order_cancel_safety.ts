import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { encode } from 'next-auth/jwt';
import { upsertAuthUser } from '../lib/authDb';
import { createOrGetPortfolio, getRawDatabase } from '../lib/portfolioDb';
import { localDatabase } from './localDatabase';
import { withNextRequestContext } from './nextRequestContext';

test('order cancellation rejects cross-site mutations and contains storage failures', async (t) => {
  if (!process.env.TEST_DATABASE_URL) throw new Error('Run with release/local_postgres.py');
  t.after(await localDatabase());
  const origin = 'http://localhost:3100';
  const secret = 'cancel-order-local-fixture';
  Object.assign(process.env, { NEXTAUTH_URL: origin, NEXTAUTH_SECRET: secret });
  const require = createRequire(import.meta.url);
  const { NextRequest } = require('next/server') as typeof import('next/server');
  const { POST } = require('../app/api/demo-portfolios/[id]/orders/[orderId]/cancel/route.ts') as typeof import('../app/api/demo-portfolios/[id]/orders/[orderId]/cancel/route');
  const alice = await upsertAuthUser({ provider: 'google', providerSubject: 'cancel-alice' });
  const bob = await upsertAuthUser({ provider: 'google', providerSubject: 'cancel-bob' });
  const portfolio = await createOrGetPortfolio({ userId: alice.id, portfolioType: 'crypto', startingCapitalCents: 100000n });
  const tokens = new Map(await Promise.all([alice, bob].map(async user => [user.id, await encode({ secret, token: { id: user.id } })] as const)));
  const db = getRawDatabase();
  const logs: unknown[][] = [];
  t.mock.method(console, 'error', (...args: unknown[]) => logs.push(args));
  async function seed(id: string, side = 'buy') {
    const reserved = side === 'buy' ? '100' : '0';
    await db.prepare(`INSERT INTO token_monitor.demo_portfolio_orders (
      id,portfolio_id,session_id,asset_mint,asset_name,asset_symbol,side,order_type,quantity_units,
      limit_price_cents,reserved_cash_cents,reserved_quantity_units,status,created_at,updated_at,idempotency_key
    ) VALUES (?,?,?,'fixture','Fixture','FIX',?,'limit','100000000','100',?,?,'pending',1000,1000,?)`)
      .run(id, portfolio.id, portfolio.sessionId, side, reserved, side === 'sell' ? '100000000' : '0', id);
    if (reserved !== '0') await db.prepare(`UPDATE token_monitor.demo_portfolios SET reserved_cash_cents =
      CAST(CAST(reserved_cash_cents AS BIGINT) + 100 AS TEXT) WHERE id = ?`).run(portfolio.id);
  }
  async function call(id: string, userId = alice.id, crossSite = false) {
    const headers = new Headers();
    if (userId) headers.set('cookie', `next-auth.session-token=${tokens.get(userId)}`);
    if (crossSite) headers.set('sec-fetch-site', 'cross-site');
    const request = new NextRequest(`${origin}/api/demo-portfolios/${portfolio.id}/orders/${id}/cancel`, { method: 'POST', headers });
    return withNextRequestContext(request, () => POST(request, { params: Promise.resolve({ id: portfolio.id, orderId: id }) }));
  }
  async function snapshot() {
    return {
      portfolio: await db.prepare('SELECT * FROM token_monitor.demo_portfolios WHERE id = ?').get(portfolio.id),
      orders: await db.prepare('SELECT * FROM token_monitor.demo_portfolio_orders ORDER BY id').all(),
      ledger: await db.prepare('SELECT * FROM token_monitor.demo_portfolio_ledger ORDER BY id').all(),
    };
  }
  await t.test('cross-site cancellation leaves orders and balances unchanged', async () => {
    await seed('cross-site');
    const before = await snapshot();
    assert.equal((await call('cross-site', alice.id, true)).status, 403);
    assert.deepEqual(await snapshot(), before);
  });
  await t.test('database failure rolls back and returns private generic JSON', async (subtest) => {
    await seed('storage-fault');
    const before = await snapshot();
    await db.prepare(`CREATE FUNCTION token_monitor.cancel_fixture_fault() RETURNS trigger LANGUAGE plpgsql AS
      'BEGIN RAISE EXCEPTION ''PRIVATE_CANCEL_DATABASE_DETAIL''; END'`).run();
    await db.prepare(`CREATE TRIGGER cancel_fixture_fault BEFORE UPDATE ON token_monitor.demo_portfolios
      FOR EACH ROW EXECUTE FUNCTION token_monitor.cancel_fixture_fault()`).run();
    subtest.after(async () => {
      await db.prepare('DROP TRIGGER cancel_fixture_fault ON token_monitor.demo_portfolios').run();
      await db.prepare('DROP FUNCTION token_monitor.cancel_fixture_fault()').run();
    });
    const response = await call('storage-fault');
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: 'Demo order cancellation is temporarily unavailable.' });
    assert.match(response.headers.get('cache-control') ?? '', /private.*no-store/);
    assert.deepEqual(await snapshot(), before);
  });
  await t.test('auth, foreign ownership, and missing order preserve balances', async () => {
    const before = await snapshot();
    assert.equal((await call('storage-fault', '')).status, 401);
    assert.equal((await call('storage-fault', bob.id)).status, 404);
    assert.equal((await call('missing-order')).status, 404);
    assert.deepEqual(await snapshot(), before);
  });
  await t.test('concurrent cancellation releases cash exactly once', async () => {
    await seed('concurrent');
    const before = await db.prepare('SELECT cash_balance_cents,reserved_cash_cents FROM token_monitor.demo_portfolios WHERE id = ?').get(portfolio.id) as Record<string, string>;
    const responses = await Promise.all([call('concurrent'), call('concurrent')]);
    assert.deepEqual(responses.map(response => response.status).sort(), [200, 409]);
    const after = await db.prepare('SELECT cash_balance_cents,reserved_cash_cents FROM token_monitor.demo_portfolios WHERE id = ?').get(portfolio.id) as Record<string, string>;
    assert.equal(after.cash_balance_cents, before.cash_balance_cents);
    assert.equal(BigInt(after.reserved_cash_cents), BigInt(before.reserved_cash_cents) - 100n);
    assert.equal((await call('concurrent')).status, 409);
  });
  await t.test('sell cancellation clears reserved quantity without changing cash', async () => {
    await seed('sell-order', 'sell');
    const before = await db.prepare('SELECT cash_balance_cents,reserved_cash_cents FROM token_monitor.demo_portfolios WHERE id = ?').get(portfolio.id);
    assert.equal((await call('sell-order')).status, 200);
    const row = await db.prepare('SELECT status,reserved_quantity_units,reserved_cash_cents FROM token_monitor.demo_portfolio_orders WHERE id = ?').get('sell-order');
    assert.deepEqual(row, { status: 'cancelled', reserved_quantity_units: '0', reserved_cash_cents: '0' });
    assert.deepEqual(await db.prepare('SELECT cash_balance_cents,reserved_cash_cents FROM token_monitor.demo_portfolios WHERE id = ?').get(portfolio.id), before);
  });
  assert.doesNotMatch(JSON.stringify(logs), /PRIVATE_CANCEL|cancel_fixture|postgresql:|UPDATE|SELECT/i);
});
