import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { encode } from 'next-auth/jwt';
import { upsertAuthUser } from '../lib/authDb';
import { postgres } from '../lib/postgres';
import { localDatabase } from './localDatabase';
import { withNextRequestContext } from './nextRequestContext';

test('demo portfolio API keeps client validation separate from private storage failures', async (t) => {
  if (!process.env.TEST_DATABASE_URL) throw new Error('Run with release/local_postgres.py');
  t.after(await localDatabase());
  const origin = 'http://localhost:3100';
  const secret = 'portfolio-api-errors-local-fixture';
  Object.assign(process.env, { NEXTAUTH_URL: origin, NEXTAUTH_SECRET: secret });
  const require = createRequire(import.meta.url);
  const { NextRequest } = require('next/server') as typeof import('next/server');
  const { GET, POST } = require('../app/api/demo-portfolios/route.ts') as typeof import('../app/api/demo-portfolios/route');
  const alice = await upsertAuthUser({ provider: 'google', providerSubject: 'api-errors-alice' });
  const bob = await upsertAuthUser({ provider: 'google', providerSubject: 'api-errors-bob' });
  const tokens = new Map([
    [alice.id, await encode({ secret, token: { id: alice.id } })],
    [bob.id, await encode({ secret, token: { id: bob.id } })],
  ]);
  const logs: unknown[][] = [];
  t.mock.method(console, 'error', (...args: unknown[]) => { logs.push(args); });
  async function call(method: 'GET' | 'POST', body?: string, userId = alice.id, extra: Record<string, string> = {}) {
    const headers = new Headers({ 'content-type': 'application/json', ...extra });
    if (userId) headers.set('cookie', `next-auth.session-token=${tokens.get(userId)}`);
    const request = new NextRequest(origin + '/api/demo-portfolios', { method, headers, body });
    return withNextRequestContext(request, () => method === 'GET' ? GET() : POST(request));
  }
  await t.test('storage failure does not expose database relation names', async (subtest) => {
    await postgres.prepare('ALTER TABLE token_monitor.demo_portfolios RENAME TO fixture_private_portfolios').run();
    subtest.after(() => postgres.prepare('ALTER TABLE token_monitor.fixture_private_portfolios RENAME TO demo_portfolios').run());
    for (const method of ['POST', 'GET'] as const) {
      const response = await call(method, method === 'POST' ? '{"portfolioType":"crypto"}' : undefined);
      assert.equal(response.status, 503);
      assert.deepEqual(await response.json(), { error: 'Demo portfolios are temporarily unavailable.' });
      assert.match(response.headers.get('cache-control') ?? '', /private.*no-store/);
    }
  });
  await t.test('requires an account before parsing input', async () => {
    assert.equal((await call('GET', undefined, '')).status, 401);
    assert.equal((await call('POST', '{', '')).status, 401);
  });
  await t.test('malformed, oversized, non-object and invalid capital requests do not create data', async () => {
    for (const body of ['{', '', 'null', '[]', '123', '{}', '{"portfolioType":"other"}',
      '{"portfolioType":"crypto","startingCapitalUsd":{}}', '{"portfolioType":"crypto","startingCapitalUsd":null}',
      '{"portfolioType":"crypto","startingCapitalUsd":"9.99"}', '{"portfolioType":"crypto","startingCapitalUsd":"1000000.01"}']) {
      assert.equal((await call('POST', body)).status, 400);
    }
    assert.equal((await call('POST', JSON.stringify({ portfolioType: 'crypto', padding: '😀'.repeat(1100) }))).status, 413);
    assert.equal((await call('POST', '{}', alice.id, { 'content-type': 'text/plain' })).status, 415);
    assert.equal((await call('POST', '{}', alice.id, { 'sec-fetch-site': 'cross-site' })).status, 403);
    const row = await postgres.prepare('SELECT count(*) AS count FROM token_monitor.demo_portfolios').get() as { count: number };
    assert.equal(row.count, 0);
  });
  await t.test('valid creation and repeated creation retain balances and ownership', async () => {
    const first = await call('POST', '{"portfolioType":"crypto","startingCapitalUsd":"1000"}');
    assert.equal(first.status, 201);
    const initial = await first.json();
    assert.equal(initial.portfolio.cashBalanceCents, '100000');
    const repeat = await call('POST', '{"portfolioType":"crypto","startingCapitalUsd":"500"}');
    assert.equal(repeat.status, 200);
    const repeated = await repeat.json();
    assert.equal(repeated.portfolio.id, initial.portfolio.id);
    assert.equal(repeated.portfolio.cashBalanceCents, '100000');
    const aliceList = await call('GET');
    assert.equal((await aliceList.json()).portfolios.length, 1);
    const bobList = await call('GET', undefined, bob.id);
    assert.deepEqual((await bobList.json()).portfolios, []);
  });
  await t.test('authentication storage errors have the same private boundary', async (subtest) => {
    await postgres.prepare('ALTER TABLE token_monitor.auth_users RENAME COLUMN profile_name TO fixture_private_profile_name').run();
    subtest.after(() => postgres.prepare('ALTER TABLE token_monitor.auth_users RENAME COLUMN fixture_private_profile_name TO profile_name').run());
    for (const method of ['GET', 'POST'] as const) {
      const response = await call(method, method === 'POST' ? '{"portfolioType":"stocks"}' : undefined);
      assert.equal(response.status, 503);
      assert.deepEqual(await response.json(), { error: 'Demo portfolios are temporarily unavailable.' });
    }
  });
  const text = JSON.stringify(logs);
  assert.equal(/fixture_private|demo_portfolios|profile_name|postgresql:|SELECT|INSERT/i.test(text), false,
    'Server logs must omit raw database messages and query details');
});
