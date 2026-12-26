import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import type { AxiosStatic } from 'axios';
import { NextRequest } from 'next/server';
const require = createRequire(import.meta.url);
const axios: AxiosStatic = require('axios');
const { AxiosError, AxiosHeaders } = axios;
const originalGet = axios.get;
const originalError = console.error;
const logged: unknown[] = [];
console.error = (...args) => { logged.push(...args); };
let calls = 0;
axios.get = (async (_url: string, config: { params: { 'api-key': string } }) => {
  calls++;
  if (config.params['api-key'] === 'limited-secret') throw new AxiosError('rate limited', 'ERR_BAD_REQUEST', undefined, undefined,
    { data: {}, status: 429, statusText: 'Too Many Requests', headers: new AxiosHeaders({ 'retry-after': '30' }), config: { headers: new AxiosHeaders() } });
  return { data: [{ signature: 'test-signature', timestamp: 1 }], status: 200, headers: {} };
}) as typeof axios.get;
const { HeliusService } = require('../lib/helius.ts') as typeof import('../lib/helius');
const { POST } = require('../app/api/transactions/route.ts') as typeof import('../app/api/transactions/route');
try {
  const a = new HeliusService('key-a-secret');
  const b = new HeliusService('key-b-secret');
  const [first, concurrent] = await Promise.all([a.getTransactionHistoryWithMeta('mint'), a.getTransactionHistoryWithMeta('mint')]);
  assert.equal(calls, 1);
  assert.equal(first.fetchedAt, concurrent.fetchedAt);
  const cached = await a.getTransactionHistoryWithMeta('mint');
  assert.equal(cached.cached, true);
  assert.equal(cached.fetchedAt, first.fetchedAt);
  await b.getTransactionHistoryWithMeta('mint');
  assert.equal(calls, 2, 'different API keys must not share cached results');
  await a.getTransactionHistoryWithMeta('mint', { before: 'cursor' });
  await a.getTransactionHistoryWithMeta('mint', { before: 'cursor' });
  assert.equal(calls, 4, 'historical cursor requests are not cached');
  const limited = new HeliusService('limited-secret');
  await assert.rejects(() => limited.getTransactionHistoryWithMeta('mint'));
  await assert.rejects(() => limited.getTransactionHistoryWithMeta('another-mint'));
  assert.equal(calls, 5, 'retry cooldown is shared for the provider key');
  let released = false;
  const expired = new Error('admission expired');
  await assert.rejects(() => a.getTransactionHistoryWithMeta('late-dispatch', {}, {
    coalescingKey: 'fixture',
    reserve: async () => ({
      deadline: performance.now() - 1,
      expired: () => expired,
      release: async () => { released = true; },
    }),
  }), expired);
  assert.ok(released);
  assert.equal(calls, 5, 'an expired admission never reaches the provider');
  assert.doesNotMatch(JSON.stringify(logged), /secret/);
  const invalid = await POST(new NextRequest('http://localhost/api/transactions', { method: 'POST', body: JSON.stringify({ tokenAddress: 'not-a-mint' }), headers: { 'content-type': 'application/json' } }));
  assert.equal(invalid.status, 400);
  console.log('Helius cache isolation, timestamps, cursor validation and rate-limit cooldown checks passed');
} finally { axios.get = originalGet; console.error = originalError; }
