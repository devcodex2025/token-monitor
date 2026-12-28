import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import axios from 'axios';
import { encode } from 'next-auth/jwt';
import { upsertAuthUser } from '../lib/authDb';
import { createOrGetPortfolio, getPortfolioById, getRawDatabase } from '../lib/portfolioDb';
import { localDatabase } from './localDatabase';
import { withNextRequestContext } from './nextRequestContext';

test('order API contains storage faults without changing balances or reservations', async (t) => {
  if (!process.env.TEST_DATABASE_URL) throw new Error('Run with release/local_postgres.py');
  t.after(await localDatabase());
  const origin = 'http://localhost:3100';
  const secret = 'order-api-errors-local-fixture';
  Object.assign(process.env, { NEXTAUTH_URL: origin, NEXTAUTH_SECRET: secret, COINGECKO_PRO_API_KEY: 'offline-order-fixture' });
  Object.assign(globalThis, { __tokenStockDiscovery: {
    assets: [], checkedAt: Date.now(), sourceStatus: 'offline fixture', coverageLimitations: [],
  } });
  const mint = 'So11111111111111111111111111111111111111112';
  let providerCalls = 0;
  const fixtureGet = async (url: string) => {
    providerCalls++;
    if (url.includes('/simple/token_price/')) return { data: { [mint]: { usd: 100, last_updated_at: Math.floor(Date.now() / 1000) } } };
    if (url.includes('/tokens/multi/')) return { data: { data: [{ id: mint, type: 'token', attributes: { address: mint, name: 'Offline fixture', symbol: 'FIX' } }], included: [] } };
    throw new Error('Unexpected offline provider request');
  };
  t.mock.method(axios, 'get', fixtureGet);
  t.mock.method(globalThis, 'fetch', () => { throw new Error('External fetch prohibited'); });
  const logs: unknown[][] = [];
  t.mock.method(console, 'error', (...args: unknown[]) => { logs.push(args); });
  const require = createRequire(import.meta.url);
  const cjsAxios = require('axios') as typeof axios;
  if (cjsAxios !== axios) t.mock.method(cjsAxios, 'get', fixtureGet);
  let blockedHttp = 0;
  const blockHttp = () => { blockedHttp++; throw new Error('Offline fixture prohibits HTTP transport'); };
  for (const module of ['node:http', 'node:https']) {
    const transport = require(module);
    t.mock.method(transport, 'request', blockHttp);
    t.mock.method(transport, 'get', blockHttp);
  }
  const { NextRequest } = require('next/server') as typeof import('next/server');
  const { GET, POST } = require('../app/api/demo-portfolios/[id]/orders/route.ts') as typeof import('../app/api/demo-portfolios/[id]/orders/route');
  const alice = await upsertAuthUser({ provider: 'google', providerSubject: 'order-api-alice' });
  const bob = await upsertAuthUser({ provider: 'google', providerSubject: 'order-api-bob' });
  const portfolio = await createOrGetPortfolio({ userId: alice.id, portfolioType: 'crypto', startingCapitalCents: 100_000n });
  const db = getRawDatabase();
  const tokens = new Map([
    [alice.id, await encode({ secret, token: { id: alice.id } })],
    [bob.id, await encode({ secret, token: { id: bob.id } })],
  ]);
  const pending = { side: 'buy', quantity: '1', assetMint: mint, orderType: 'limit', limitPriceUsd: '10', idempotencyKey: 'pending-fixture' };
  async function call(method: 'GET' | 'POST', body?: string, userId = alice.id, extra: Record<string, string> = {}, query = '') {
    const headers = new Headers({ 'content-type': 'application/json', ...extra });
    if (userId) headers.set('cookie', `next-auth.session-token=${tokens.get(userId)}`);
    const request = new NextRequest(`${origin}/api/demo-portfolios/${portfolio.id}/orders${query}`, { method, headers, body });
    const context = { params: Promise.resolve({ id: portfolio.id }) };
    return withNextRequestContext(request, () => method === 'GET' ? GET(request, context) : POST(request, context));
  }
  async function snapshot() {
    return {
      portfolio: await getPortfolioById(portfolio.id, alice.id),
      orders: await db.prepare('SELECT * FROM token_monitor.demo_portfolio_orders WHERE portfolio_id = ? ORDER BY id').all(portfolio.id),
      trades: await db.prepare('SELECT * FROM token_monitor.demo_portfolio_trades WHERE portfolio_id = ? ORDER BY id').all(portfolio.id),
      positions: await db.prepare('SELECT * FROM token_monitor.demo_portfolio_positions WHERE portfolio_id = ? ORDER BY id').all(portfolio.id),
      ledger: await db.prepare('SELECT * FROM token_monitor.demo_portfolio_ledger WHERE portfolio_id = ? ORDER BY id').all(portfolio.id),
      events: await db.prepare('SELECT * FROM token_monitor.demo_portfolio_events WHERE portfolio_id = ? ORDER BY id').all(portfolio.id),
    };
  }
  const baseline = await snapshot();
  await t.test('transaction failure is private and rolls back the cash reservation', async (subtest) => {
    await db.prepare(`CREATE FUNCTION token_monitor.fixture_order_failure() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'PRIVATE_ORDER_STORAGE_DETAIL'; END $$`).run();
    await db.prepare(`CREATE TRIGGER fixture_order_failure BEFORE INSERT ON token_monitor.demo_portfolio_orders
      FOR EACH ROW EXECUTE FUNCTION token_monitor.fixture_order_failure()`).run();
    subtest.after(async () => {
      await db.prepare('DROP TRIGGER fixture_order_failure ON token_monitor.demo_portfolio_orders').run();
      await db.prepare('DROP FUNCTION token_monitor.fixture_order_failure()').run();
    });
    const response = await call('POST', JSON.stringify(pending));
    assert.deepEqual(await snapshot(), baseline, 'A failed order must not leave a reservation or other financial mutation');
    assert.deepEqual(await response.json(), { error: 'Demo orders are temporarily unavailable.' });
    assert.equal(response.status, 503);
    assert.match(response.headers.get('cache-control') ?? '', /private.*no-store/);
  });
  await t.test('authentication and ownership precede invalid body parsing', async () => {
    for (const method of ['GET', 'POST'] as const) {
      assert.equal((await call(method, method === 'POST' ? '{' : undefined, '')).status, 401);
      assert.equal((await call(method, method === 'POST' ? '{' : undefined, bob.id)).status, 404);
    }
  });
  await t.test('invalid requests do not reserve cash or call market providers', async () => {
    const count = providerCalls;
    for (const body of ['{', '', 'null', '[]', '{}', JSON.stringify({ ...pending, quantity: '0' })]) {
      assert.equal((await call('POST', body)).status, 400);
    }
    assert.equal((await call('POST', JSON.stringify({ ...pending, padding: '😀'.repeat(1100) }))).status, 413);
    assert.equal((await call('POST', '{}', alice.id, { 'content-type': 'text/plain' })).status, 415);
    assert.equal((await call('POST', '{}', alice.id, { 'sec-fetch-site': 'cross-site' })).status, 403);
    assert.equal(providerCalls, count);
    assert.deepEqual(await snapshot(), baseline);
  });
  await t.test('valid pending order and idempotent replay preserve existing trading behavior', async () => {
    const created = await call('POST', JSON.stringify(pending));
    assert.equal(created.status, 201);
    const value = await created.json();
    assert.equal(value.reservedCashCents, '1001');
    const once = await snapshot();
    const replay = await call('POST', JSON.stringify(pending));
    assert.equal(replay.status, 200);
    assert.equal((await replay.json()).orderId, value.orderId);
    assert.deepEqual(await snapshot(), once);
    const conflict = await call('POST', JSON.stringify({ ...pending, quantity: '2' }));
    assert.equal(conflict.status, 409);
    assert.deepEqual(await snapshot(), once);
    const denied = await call('POST', JSON.stringify({ ...pending, orderType: 'market', quantity: '10000', idempotencyKey: 'insufficient-fixture' }));
    assert.equal(denied.status, 409, 'Expected trading conflicts retain their actionable 409 response');
    assert.match((await denied.json()).error, /virtual cash/i);
    assert.deepEqual(await snapshot(), once);
    assert.equal((await call('GET')).status, 200);
  });
  await t.test('list storage failures do not escape the JSON boundary', async (subtest) => {
    await db.prepare('ALTER TABLE token_monitor.demo_portfolio_orders RENAME TO fixture_private_orders').run();
    subtest.after(() => db.prepare('ALTER TABLE token_monitor.fixture_private_orders RENAME TO demo_portfolio_orders').run());
    const response = await call('GET');
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: 'Demo orders are temporarily unavailable.' });
  });
  await t.test('auth storage failures use the same private response', async (subtest) => {
    await db.prepare('ALTER TABLE token_monitor.auth_users RENAME COLUMN profile_name TO fixture_private_profile_name').run();
    subtest.after(() => db.prepare('ALTER TABLE token_monitor.auth_users RENAME COLUMN fixture_private_profile_name TO profile_name').run());
    for (const method of ['GET', 'POST'] as const) {
      const response = await call(method, method === 'POST' ? JSON.stringify(pending) : undefined);
      assert.equal(response.status, 503);
      assert.deepEqual(await response.json(), { error: 'Demo orders are temporarily unavailable.' });
    }
  });
  assert.equal(/PRIVATE_ORDER_STORAGE_DETAIL|fixture_private|profile_name|demo_portfolio_orders|postgresql:/i.test(JSON.stringify(logs)), false);
  assert.equal(blockedHttp, 0, 'All HTTP requests must terminate at the explicit provider fixtures');
});
