import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { Client } from 'pg';
import bs58 from 'bs58';
import { encode } from 'next-auth/jwt';
import type { AxiosStatic } from 'axios';
import { localDatabase } from './localDatabase';

Object.assign(globalThis, { AsyncLocalStorage });
const { requestAsyncStorage } = await import('next/dist/client/components/request-async-storage.external.js');
const { RequestAsyncStorageWrapper } = await import('next/dist/server/async-storage/request-async-storage-wrapper.js');
const require = createRequire(import.meta.url);
const { NextRequest } = require('next/server') as typeof import('next/server');
const axios: AxiosStatic = require('axios');
const { POST } = require('../app/api/transactions/route.ts') as typeof import('../app/api/transactions/route');
const { encodeHeliusApiKey } = require('../lib/heliusKey.ts') as typeof import('../lib/heliusKey');
const { closeDatabase } = require('../lib/postgres.ts') as typeof import('../lib/postgres');

const sharedKey = 'quota-fixture-shared-secret';
const ownKey = 'quota-fixture-own-secret';
const sessionSecret = 'quota-session-fixture';
const alice = 'quota-account-alice';
const bob = 'quota-account-bob';
const day = 86_400_000;
const mint = (index: number) => bs58.encode(Buffer.alloc(32, index));
const cursor = bs58.encode(Buffer.alloc(64, 7));

test('transaction history enforces shared credits, paging, and cross-connection admission', async (t) => {
  if (!process.env.TEST_DATABASE_URL) throw new Error('Run with release/local_postgres.py');
  const fixture = new URL(process.env.TEST_DATABASE_URL);
  assert.equal(fixture.hostname, '127.0.0.1');
  assert.equal(fixture.pathname, '/postgres');
  const roleFixture = new Client({ connectionString: fixture.href });
  await roleFixture.connect();
  try {
    await roleFixture.query('CREATE ROLE token_monitor_app NOLOGIN NOINHERIT');
  } finally {
    await roleFixture.end();
  }

  const cleanup = await localDatabase();
  const databaseUrl = new URL(process.env.DATABASE_URL!);
  const admin = new Client({ connectionString: databaseUrl.href });
  await admin.connect();
  t.after(async () => {
    await closeDatabase();
    await admin.end();
    await cleanup();
  });
  // Stand in for production's separate runtime login without creating credentials.
  await admin.query('GRANT USAGE ON SCHEMA token_monitor TO token_monitor_app');
  await admin.query('GRANT SELECT ON token_monitor.auth_users, token_monitor.premium_grants, token_monitor.tmr_orders TO token_monitor_app');
  await admin.query(`
    CREATE POLICY quota_fixture_auth ON token_monitor.auth_users FOR SELECT TO token_monitor_app USING (true);
    CREATE POLICY quota_fixture_grants ON token_monitor.premium_grants FOR SELECT TO token_monitor_app USING (true);
    CREATE POLICY quota_fixture_orders ON token_monitor.tmr_orders FOR SELECT TO token_monitor_app USING (true);
  `);
  for (const id of [alice, bob]) {
    await admin.query(`
      INSERT INTO token_monitor.auth_users (id, provider, provider_subject, created_at, updated_at)
      VALUES ($1, 'google', $1, $2, $2);
    `, [id, Date.now()]);
    await admin.query('INSERT INTO token_monitor.premium_grants VALUES ($1,$2,$3)', [id, Date.now(), 'quota fixture']);
  }
  databaseUrl.searchParams.set('options', '-c role=token_monitor_app');
  process.env.DATABASE_URL = databaseUrl.href;
  process.env.NEXTAUTH_URL = 'http://localhost';
  process.env.NEXTAUTH_SECRET = sessionSecret;
  process.env.HELIUS_API_KEY = sharedKey;
  process.env.MONITOR_SHARED_ACCOUNT_DAILY_CREDIT_CAP = '200';

  const sessions = new Map(await Promise.all([alice, bob].map(async id =>
    [id, await encode({ secret: sessionSecret, token: { id } })] as const,
  )));
  const attempts: { key: string; before?: string }[] = [];
  let unblock: () => void = () => {};
  let observeDispatch: () => void = () => {};
  const blocked = new Promise<void>(resolve => { unblock = resolve; });
  const dispatched = new Promise<void>(resolve => { observeDispatch = resolve; });
  t.after(unblock);
  t.mock.method(axios, 'get', async (url: string, config: { params: { 'api-key': string; before?: string; limit: number }; maxRedirects?: number }) => {
    const { 'api-key': key, before, limit } = config.params;
    attempts.push({ key, before });
    assert.equal(limit, 100);
    if (key !== ownKey) assert.equal(config.maxRedirects, 0);
    if (url.includes(mint(1)) && key === sharedKey && !before) {
      observeDispatch();
      await blocked;
      return { data: Array.from({ length: 100 }, () => ({ signature: cursor, type: 'UNKNOWN', tokenTransfers: [] })), status: 200, headers: {} };
    }
    if (url.includes(mint(4))) throw new Error('fixture provider failed');
    return { data: [], status: 200, headers: {} };
  });

  async function request(account: string | null, tokenAddress: string, before?: string, personal = false) {
    const cookie = [
      account ? `next-auth.session-token=${sessions.get(account)}` : '',
      personal ? `heliusApiKey=${encodeHeliusApiKey(ownKey)}` : '',
    ].filter(Boolean).join('; ');
    const req = new NextRequest('http://localhost/api/transactions', {
      method: 'POST', headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ tokenAddress, before }),
    });
    return RequestAsyncStorageWrapper.wrap(requestAsyncStorage, { req }, () => POST(req));
  }

  async function expectRejection(response: Response, status: number, code: string, scope?: string) {
    assert.equal(response.status, status);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    const body = await response.json();
    assert.equal(body.code, code);
    assert.equal(body.scope, scope);
    assert.equal(body.needsApiKey, undefined);
    assert.doesNotMatch(JSON.stringify(body), /quota-fixture|quota-account/);
    if (status === 429) {
      assert.ok(Number.isInteger(body.retryAfterSeconds) && body.retryAfterSeconds > 0);
      assert.equal(response.headers.get('retry-after'), String(body.retryAfterSeconds));
    }
    return body.retryAfterSeconds;
  }

  async function usage() {
    return (await admin.query('SELECT account_hash, key_fingerprint, credits FROM token_monitor.monitor_history_usage')).rows;
  }

  delete process.env.MONITOR_SHARED_CREDIT_BUDGET;
  await expectRejection(await request(null, mint(1)), 401, 'MONITOR_SIGN_IN_REQUIRED');
  for (const invalid of [undefined, '', '0', '1', '99', '1000001', '100.5', '1e3', '1000\n']) {
    if (invalid === undefined) delete process.env.MONITOR_SHARED_CREDIT_BUDGET;
    else process.env.MONITOR_SHARED_CREDIT_BUDGET = invalid;
    await expectRejection(await request(alice, mint(1)), 503, 'MONITOR_QUOTA_UNAVAILABLE');
  }
  assert.equal(attempts.length, 0);
  assert.deepEqual(await usage(), []);
  const own = await request(null, mint(2), undefined, true);
  assert.equal(own.status, 200);
  assert.equal((await own.json()).paginationMode, undefined);
  assert.equal(attempts.length, 1);
  assert.deepEqual(await usage(), []);

  process.env.MONITOR_SHARED_CREDIT_BUDGET = '300';
  const initial = request(alice, mint(1));
  try {
    await Promise.race([dispatched, initial.then(response => { throw new Error(`Expected provider dispatch; got ${response.status}`); })]);
    const lease = await admin.query(`
      SELECT available_at - reserved_at AS duration
      FROM token_monitor.monitor_history_gate JOIN token_monitor.monitor_history_usage
      ON lease_id = id
    `);
    assert.ok(Number(lease.rows[0].duration) >= 30_000);
    const duplicate = request(alice, mint(1));
    const competing = await Promise.all(Array.from({ length: 3 }, (_, i) => request(bob, mint(10 + i))));
    for (const denied of competing) {
      await expectRejection(denied, 429, 'MONITOR_RATE_LIMITED');
    }
    assert.equal(attempts.length, 2);
    assert.equal((await usage()).length, 1);
    unblock();
    for (const response of await Promise.all([initial, duplicate])) {
      assert.equal(response.status, 200);
      const page = await response.json();
      assert.equal(page.paginationMode, 'single-page');
      assert.equal(page.rawCount, 100);
      assert.equal(page.hasMore, true);
      assert.equal(page.lastSignature, cursor);
    }
  } finally {
    unblock();
  }
  assert.equal(attempts.length, 2, 'coalesced shared request uses one upstream call');
  const cached = await request(bob, mint(1));
  assert.equal((await cached.json()).cached, true);
  assert.equal(attempts.length, 2);
  await expectRejection(await request(alice, mint(1), cursor), 429, 'MONITOR_RATE_LIMITED');
  await delay(1050);

  const next = await request(alice, mint(1), cursor);
  assert.equal(next.status, 200);
  assert.equal((await next.json()).hasMore, false);
  assert.equal(attempts.at(-1)?.before, cursor);
  const accountRetry = await expectRejection(await request(alice, mint(3)), 429, 'MONITOR_QUOTA_EXCEEDED', 'account');
  assert.ok(accountRetry > 23 * 3600 && accountRetry <= 24 * 3600);
  assert.equal(attempts.length, 3);
  await delay(1050);

  assert.equal((await request(bob, mint(4))).status, 500);
  assert.equal((await usage()).length, 3, 'a failed upstream request remains charged');
  await admin.query('DELETE FROM token_monitor.premium_grants WHERE user_id = $1', [alice]);
  await admin.query('DELETE FROM token_monitor.auth_users WHERE id = $1', [alice]);
  assert.equal((await usage()).length, 3, 'deleting an account leaves shared usage intact');
  await expectRejection(await request(alice, mint(1)), 401, 'MONITOR_SIGN_IN_REQUIRED');
  process.env.HELIUS_API_KEY = 'rotated-fixture-shared-secret';
  const sharedRetry = await expectRejection(await request(bob, mint(5)), 429, 'MONITOR_QUOTA_EXCEEDED', 'shared');
  assert.ok(sharedRetry > 30 * 86400 && sharedRetry <= 31 * 86400);
  assert.equal(attempts.length, 4);
  assert.ok((await usage()).every(row =>
    row.credits === 100 && row.key_fingerprint === createHash('sha256').update(sharedKey).digest('hex')
    && /^[0-9a-f]{64}$/.test(row.account_hash)));
  assert.equal((await request(null, mint(5), undefined, true)).status, 200);
  assert.equal((await usage()).length, 3);

  // Expiration reopens the shared budget and pruning only removes expired rows.
  await delay(1050);
  await admin.query('UPDATE token_monitor.monitor_history_usage SET reserved_at = reserved_at - $1', [32 * day]);
  const raced = await Promise.all(Array.from({ length: 3 }, (_, i) => request(bob, mint(20 + i))));
  assert.deepEqual(raced.map(response => response.status).sort(), [200, 429, 429]);
  for (const denied of raced.filter(response => response.status === 429)) {
    await expectRejection(denied, 429, 'MONITOR_RATE_LIMITED');
  }
  assert.equal((await usage()).length, 1);
  // A release failure must leave the active lease intact.
  await delay(1050);
  await admin.query(`
    CREATE FUNCTION token_monitor.test_reject_release() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.lease_id IS NULL THEN RAISE EXCEPTION 'fixture release unavailable'; END IF;
      RETURN NEW;
    END; $$;
    CREATE TRIGGER test_reject_release BEFORE UPDATE ON token_monitor.monitor_history_gate
      FOR EACH ROW EXECUTE FUNCTION token_monitor.test_reject_release();
  `);
  assert.equal((await request(bob, mint(26))).status, 200);
  process.env.MONITOR_SHARED_ACCOUNT_DAILY_CREDIT_CAP = '300';
  await expectRejection(await request(bob, mint(27)), 429, 'MONITOR_RATE_LIMITED');
  const gate = await admin.query('SELECT lease_id, available_at > floor(extract(epoch FROM clock_timestamp()) * 1000) AS active FROM token_monitor.monitor_history_gate');
  assert.ok(gate.rows[0].lease_id && gate.rows[0].active);
  await admin.query('ALTER TABLE token_monitor.monitor_history_usage RENAME TO unavailable_usage');
  await expectRejection(await request(bob, mint(6)), 503, 'MONITOR_QUOTA_UNAVAILABLE');
  assert.equal(attempts.length, 7, 'storage failure never reaches the provider');
});
