import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import axios from 'axios';
import { encode } from 'next-auth/jwt';
import { upsertAuthUser } from '../lib/authDb';
import { createOrGetPortfolio } from '../lib/portfolioDb';
import { localDatabase } from './localDatabase';
import { withNextRequestContext } from './nextRequestContext';

test('demo quote rejects unsafe request bodies before contacting providers', async (t) => {
  if (!process.env.TEST_DATABASE_URL) throw new Error('Run with release/local_postgres.py');
  t.after(await localDatabase());
  const origin = 'http://localhost:3100';
  const secret = 'quote-request-local-fixture';
  Object.assign(process.env, { NEXTAUTH_URL: origin, NEXTAUTH_SECRET: secret });
  const require = createRequire(import.meta.url);
  const { NextRequest } = require('next/server') as typeof import('next/server');
  const { POST } = require('../app/api/demo-portfolios/[id]/quote/route.ts') as typeof import('../app/api/demo-portfolios/[id]/quote/route');
  const alice = await upsertAuthUser({ provider: 'google', providerSubject: 'quote-alice' });
  const bob = await upsertAuthUser({ provider: 'google', providerSubject: 'quote-bob' });
  const portfolio = await createOrGetPortfolio({ userId: alice.id, portfolioType: 'crypto', startingCapitalCents: 100_000n });
  const tokens = new Map([
    [alice.id, await encode({ secret, token: { id: alice.id } })],
    [bob.id, await encode({ secret, token: { id: bob.id } })],
  ]);
  const noProvider = () => { throw new Error('Invalid request must not contact a provider'); };
  const get = t.mock.method(axios, 'get', noProvider);
  const post = t.mock.method(axios, 'post', noProvider);
  const fetch = t.mock.method(globalThis, 'fetch', noProvider);

  async function check(body: string | undefined, userId = alice.id, extra: Record<string, string> = {}) {
    const headers = new Headers({ 'content-type': 'application/json', ...extra });
    if (userId) headers.set('cookie', `next-auth.session-token=${tokens.get(userId)}`);
    const request = new NextRequest(`${origin}/api/demo-portfolios/${portfolio.id}/quote`, { method: 'POST', headers, body });
    return withNextRequestContext(request, () => POST(request, { params: Promise.resolve({ id: portfolio.id }) }));
  }

  await t.test('returns a JSON 400 for malformed JSON', async () => {
    const result = await check('{');
    assert.equal(result.status, 400);
    assert.deepEqual(await result.json(), { error: 'Invalid JSON.' });
  });
  await t.test('preserves authentication and ownership before parsing', async () => {
    assert.equal((await check('{', '')).status, 401);
    assert.equal((await check('{', bob.id)).status, 404);
  });
  await t.test('rejects missing and non-object JSON bodies', async () => {
    for (const body of [undefined, '', 'null', '[]', '123', '"text"', '{}', '{"assetMint":123}']) {
      assert.equal((await check(body)).status, 400);
    }
  });
  await t.test('bounds actual UTF-8 bytes independently of Content-Length', async () => {
    const body = JSON.stringify({ assetMint: '😀'.repeat(1100) });
    assert.equal((await check(body)).status, 413);
    assert.equal((await check(body, alice.id, { 'content-length': '2' })).status, 413);
    assert.equal((await check('{}', alice.id, { 'content-length': '4097' })).status, 413);
  });
  await t.test('rejects non-JSON and cross-site requests', async () => {
    assert.equal((await check('{}', alice.id, { 'content-type': 'text/plain' })).status, 415);
    assert.equal((await check('{}', alice.id, { 'sec-fetch-site': 'cross-site' })).status, 403);
  });
  await t.test('retains normal JSON invalid-mint validation', async () => {
    const result = await check('{"assetMint":"invalid"}', alice.id, { 'content-type': 'application/json; charset=utf-8' });
    assert.equal(result.status, 400);
    assert.deepEqual(await result.json(), { error: 'Invalid Solana mint address' });
  });
  assert.equal(get.mock.callCount(), 0);
  assert.equal(post.mock.callCount(), 0);
  assert.equal(fetch.mock.callCount(), 0);
});
