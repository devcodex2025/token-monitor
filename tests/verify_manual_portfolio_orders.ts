import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { encode } from 'next-auth/jwt';
import { upsertAuthUser } from '../lib/authDb';
import { createOrGetPortfolio, getRawDatabase } from '../lib/portfolioDb';
import { startWorkers } from '../lib/startWorkers';
import { localDatabase } from './localDatabase';
import { withNextRequestContext } from './nextRequestContext';

test('demo-order worker starts once only after explicit opt-in', (t) => {
  const keys = ['NODE_ENV', 'DEMO_ORDER_WORKER_ENABLED', 'DEMO_ORDER_PROCESS_INTERVAL_SECONDS', 'PRICE_ALERT_INTERVAL_SECONDS'];
  const saved = keys.map(key => [key, process.env[key]] as const);
  t.after(() => {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  Object.assign(process.env, { NODE_ENV: 'test', DEMO_ORDER_PROCESS_INTERVAL_SECONDS: '30', PRICE_ALERT_INTERVAL_SECONDS: '120' });
  delete process.env.DEMO_ORDER_WORKER_ENABLED;
  const intervals: number[] = [];
  t.mock.method(globalThis, 'setInterval', (_callback: unknown, delay: number) => {
    intervals.push(delay);
    return { unref() {} };
  });

  startWorkers();
  assert.deepEqual(intervals, [120_000], 'only the price-alert timer starts by default');
  process.env.DEMO_ORDER_WORKER_ENABLED = 'true';
  startWorkers();
  assert.deepEqual(intervals, [120_000], 'the demo timer requires the exact value 1');
  process.env.DEMO_ORDER_WORKER_ENABLED = '1';
  startWorkers();
  startWorkers();
  assert.deepEqual(intervals, [120_000, 30_000], 'explicit opt-in starts one demo timer');
});

test('manual order endpoint requires a session and processes that account only', async (t) => {
  if (!process.env.TEST_DATABASE_URL) throw new Error('Run with release/local_postgres.py');
  t.after(await localDatabase());
  const origin = 'http://localhost:3100';
  const secret = 'account-demo-manual-orders-local-fixture';
  const path = '/api/demo-portfolios/process-orders';
  Object.assign(process.env, { NEXTAUTH_URL: origin, NEXTAUTH_SECRET: secret });
  const require = createRequire(import.meta.url);
  const { NextRequest } = require('next/server') as typeof import('next/server');
  const { POST } = require('../app/api/demo-portfolios/process-orders/route.ts') as typeof import('../app/api/demo-portfolios/process-orders/route');

  const alice = await upsertAuthUser({ provider: 'google', providerSubject: 'orders-alice' });
  const bob = await upsertAuthUser({ provider: 'google', providerSubject: 'orders-bob' });
  const db = getRawDatabase();
  const now = Date.now();
  for (const [id, userId] of [['alice-crypto', alice.id], ['alice-stocks', alice.id], ['bob-crypto', bob.id]] as const) {
    const portfolio = await createOrGetPortfolio({ userId, portfolioType: id.endsWith('stocks') ? 'stocks' : 'crypto', startingCapitalCents: 100_000n });
    // Expired orders exercise a real mutation without requesting market data.
    await db.prepare(`INSERT INTO token_monitor.demo_portfolio_orders
      (id, portfolio_id, session_id, asset_mint, asset_name, asset_symbol, side, order_type, quantity_units,
       status, expires_at, created_at, updated_at, idempotency_key)
      VALUES (?, ?, ?, 'fixture-mint', 'Fixture', 'TEST', 'buy', 'limit', '100000000', 'pending', ?, ?, ?, ?)
    `).run(id, portfolio.id, portfolio.sessionId, now - 1000, now - 2000, now - 2000, id);
  }

  async function check(userId?: string) {
    const headers = new Headers();
    if (userId) headers.set('cookie', `next-auth.session-token=${await encode({ secret, token: { id: userId } })}`);
    const request = new NextRequest(`${origin}${path}`, { method: 'POST', headers });
    return withNextRequestContext(request, POST);
  }

  assert.equal((await check()).status, 401);
  const readOrders = () => db.prepare('SELECT id, status FROM token_monitor.demo_portfolio_orders ORDER BY id').all();
  assert.deepEqual(await readOrders(), [
    { id: 'alice-crypto', status: 'pending' }, { id: 'alice-stocks', status: 'pending' }, { id: 'bob-crypto', status: 'pending' },
  ]);
  const response = await check(alice.id);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { processed: 0, filled: 0, expired: 2, cancelled: 0, rejected: 0, errors: [] });
  assert.deepEqual(await readOrders(), [
    { id: 'alice-crypto', status: 'expired' }, { id: 'alice-stocks', status: 'expired' }, { id: 'bob-crypto', status: 'pending' },
  ]);
  const retry = await check(alice.id);
  assert.equal((await retry.json()).expired, 0);
});
