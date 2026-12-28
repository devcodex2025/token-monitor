import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { encode } from 'next-auth/jwt';
import { upsertAuthUser } from '../lib/authDb';
import { createOrGetPortfolio, getPortfolioById, getRawDatabase } from '../lib/portfolioDb';
import { localDatabase } from './localDatabase';
import { withNextRequestContext } from './nextRequestContext';

test('invalid reset requests preserve saved portfolio state', async (t) => {
  if (!process.env.TEST_DATABASE_URL) throw new Error('Run with release/local_postgres.py');
  t.after(await localDatabase());
  const origin = 'http://localhost:3100';
  const secret = 'reset-request-local-fixture';
  Object.assign(process.env, { NEXTAUTH_URL: origin, NEXTAUTH_SECRET: secret });
  const require = createRequire(import.meta.url);
  const { NextRequest } = require('next/server') as typeof import('next/server');
  const { POST } = require('../app/api/demo-portfolios/[id]/reset/route.ts') as typeof import('../app/api/demo-portfolios/[id]/reset/route');
  const alice = await upsertAuthUser({ provider: 'google', providerSubject: 'reset-alice' });
  const bob = await upsertAuthUser({ provider: 'google', providerSubject: 'reset-bob' });
  const portfolio = await createOrGetPortfolio({ userId: alice.id, portfolioType: 'crypto', startingCapitalCents: 100_000n });
  const db = getRawDatabase();
  const now = Date.now();
  // Explicit local accounting fixtures; no provider price or real trade.
  await db.prepare(`INSERT INTO token_monitor.demo_portfolio_positions
    (id, portfolio_id, session_id, asset_mint, asset_name, asset_symbol,
     quantity_units, average_entry_price_cents, cost_basis_cents, updated_at)
    VALUES ('position', ?, ?, 'fixture-mint', 'Offline fixture', 'FIX', '100000000', '1000', '1000', ?)
  `).run(portfolio.id, portfolio.sessionId, now);
  await db.prepare(`INSERT INTO token_monitor.demo_portfolio_orders
    (id, portfolio_id, session_id, asset_mint, asset_name, asset_symbol, side,
     order_type, quantity_units, reserved_cash_cents, status, created_at, updated_at, idempotency_key)
    VALUES ('order', ?, ?, 'fixture-mint', 'Offline fixture', 'FIX', 'buy', 'limit',
      '100000000', '500', 'pending', ?, ?, 'fixture-order')
  `).run(portfolio.id, portfolio.sessionId, now, now);
  await db.prepare(`UPDATE token_monitor.demo_portfolios
    SET cash_balance_cents = '99000', reserved_cash_cents = '500' WHERE id = ?
  `).run(portfolio.id);
  await db.prepare(`INSERT INTO token_monitor.demo_portfolio_ledger
    (id, portfolio_id, session_id, entry_type, debit_cash_cents, created_at)
    VALUES ('fixture-debit', ?, ?, 'fixture_purchase', '1000', ?)
  `).run(portfolio.id, portfolio.sessionId, now);
  const tokens = new Map([
    [alice.id, await encode({ secret, token: { id: alice.id } })],
    [bob.id, await encode({ secret, token: { id: bob.id } })],
  ]);
  async function snapshot() {
    return {
      portfolio: await getPortfolioById(portfolio.id, alice.id),
      sessions: await db.prepare('SELECT * FROM token_monitor.demo_portfolio_sessions WHERE portfolio_id = ? ORDER BY id').all(portfolio.id) as Array<{ id: string; status: string }>,
      positions: await db.prepare('SELECT * FROM token_monitor.demo_portfolio_positions WHERE portfolio_id = ? ORDER BY id').all(portfolio.id),
      orders: await db.prepare('SELECT * FROM token_monitor.demo_portfolio_orders WHERE portfolio_id = ? ORDER BY id').all(portfolio.id) as Array<{ status: string }>,
      ledger: await db.prepare('SELECT * FROM token_monitor.demo_portfolio_ledger WHERE portfolio_id = ? ORDER BY id').all(portfolio.id),
      events: await db.prepare('SELECT * FROM token_monitor.demo_portfolio_events WHERE portfolio_id = ? ORDER BY id').all(portfolio.id),
    };
  }
  async function request(body: string | undefined, userId = alice.id, extra: Record<string, string> = {}) {
    const headers = new Headers({ 'content-type': 'application/json', ...extra });
    if (userId) headers.set('cookie', `next-auth.session-token=${tokens.get(userId)}`);
    const req = new NextRequest(`${origin}/api/demo-portfolios/${portfolio.id}/reset`, { method: 'POST', headers, body });
    return withNextRequestContext(req, () => POST(req, { params: Promise.resolve({ id: portfolio.id }) }));
  }
  const baseline = await snapshot();
  await t.test('malformed JSON cannot reset a portfolio', async () => {
    const result = await request('{');
    assert.deepEqual(await snapshot(), baseline, 'Malformed reset request mutated saved portfolio state');
    assert.equal(result.status, 400);
  });
  await t.test('authentication and ownership still precede body parsing', async () => {
    assert.equal((await request('{', '')).status, 401);
    assert.equal((await request('{', bob.id)).status, 404);
    assert.deepEqual(await snapshot(), baseline);
  });
  await t.test('missing, non-object and invalid capital bodies never mutate state', async () => {
    for (const body of [undefined, '', 'null', '[]', '123', '"text"',
      '{"startingCapitalUsd":{}}', '{"startingCapitalUsd":[]}', '{"startingCapitalUsd":null}',
      '{"startingCapitalUsd":true}', '{"startingCapitalUsd":"invalid"}',
      '{"startingCapitalUsd":"9.99"}', '{"startingCapitalUsd":"1000000.01"}']) {
      assert.equal((await request(body)).status, 400, `body ${body}`);
      assert.deepEqual(await snapshot(), baseline);
    }
  });
  await t.test('oversized, wrong-type and cross-site requests never mutate state', async () => {
    const large = JSON.stringify({ startingCapitalUsd: '😀'.repeat(1100) });
    for (const [body, headers, status] of [
      [large, {}, 413], [large, { 'content-length': '2' }, 413],
      ['{}', { 'content-length': '4097' }, 413],
      ['{}', { 'content-type': 'text/plain' }, 415],
      ['{}', { 'sec-fetch-site': 'cross-site' }, 403],
    ] as const) {
      assert.equal((await request(body, alice.id, headers)).status, status);
      assert.deepEqual(await snapshot(), baseline);
    }
  });
  await t.test('valid explicit reset still archives the old session and cancels pending orders', async () => {
    const result = await request('{"startingCapitalUsd":"500"}');
    assert.equal(result.status, 200);
    const after = await snapshot();
    assert.notEqual(after.portfolio?.sessionId, portfolio.sessionId);
    assert.equal(after.portfolio?.cashBalanceCents, '50000');
    assert.equal(after.positions.length, 0);
    assert.equal(after.orders[0].status, 'cancelled');
    assert.equal(after.sessions.find(row => row.id === portfolio.sessionId)?.status, 'reset');
  });
  await t.test('an explicit empty JSON object retains the documented default capital', async () => {
    assert.equal((await request('{}')).status, 200);
    assert.equal((await getPortfolioById(portfolio.id, alice.id))?.cashBalanceCents, '10000000');
  });
});
