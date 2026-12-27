import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { SMART_MONEY_CANDIDATES } from '../lib/smartMoney';
import { clearSmartMoneyVerificationCache, getVerifiedSmartMoneyWallets } from '../lib/smartMoneyVerification';
import { GET as directory } from '../app/api/smart-money/wallets/route';
import { GET as metrics } from '../app/api/smart-money/wallets/[address]/metrics/route';
import { GET as activity } from '../app/api/smart-money/wallets/[address]/activity/route';
import { POST as overlaps } from '../app/api/smart-money/overlaps/route';

const secret = 'private-provider-test-marker';
const key = 'isolated-test-key';
const headers = { cookie: `heliusApiKey=${Buffer.from(key).toString('base64')}` };
const address = SMART_MONEY_CANDIDATES[0].address;
const params = { params: Promise.resolve({ address }) };
const originalFetch = globalThis.fetch;
const originalError = console.error;
const originalWarn = console.warn;
const previousRpc = process.env.SOLANA_RPC_URL;
process.env.SOLANA_RPC_URL = 'https://rpc.invalid';
let mode: 'rpc-error' | 'ready' | 'network-error' | 'limited' = 'rpc-error';
const logs: unknown[][] = [];
console.error = (...args) => { logs.push(args); };
console.warn = (...args) => { logs.push(args); };
globalThis.fetch = async (input) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (url.hostname === 'rpc.invalid' || url.hostname === 'mainnet.helius-rpc.com') {
    return Response.json(mode === 'rpc-error'
      ? { error: { message: `RPC rejected https://rpc.invalid/?api-key=${secret}` } }
      : { result: { value: SMART_MONEY_CANDIDATES.map(() => ({})) } });
  }
  if (!['subglow.io', 'api.helius.xyz'].includes(url.hostname)) throw new Error('Unexpected provider host');
  if (mode === 'network-error') throw new Error(`Fetch failed https://${url.hostname}/?api-key=${secret}`);
  if (mode === 'limited') return new Response('', { status: 429 });
  if (url.hostname === 'api.helius.xyz') return Response.json([]);
  const wallet = SMART_MONEY_CANDIDATES.find(wallet => url.pathname.endsWith(wallet.address));
  const response = new Response(wallet
    ? `<a href="${wallet.twitterUrl}">${wallet.address}</a> Kolscan lists this wallet as ${wallet.kolscanLabel} (@${wallet.twitterUrl.split('/').pop()} on X)`
    : '');
  Object.defineProperty(response, 'url', { value: url.href });
  return response;
};
const getRequest = (path: string) => new NextRequest('http://localhost' + path, { headers });
const calls = {
  directory: () => directory(getRequest('/api/smart-money/wallets?refresh=true')),
  metrics: () => metrics(getRequest(`/api/smart-money/wallets/${address}/metrics`), params),
  activity: () => activity(getRequest(`/api/smart-money/wallets/${address}/activity?period=24h&mode=latest`), params),
  overlaps: () => overlaps(new NextRequest('http://localhost/api/smart-money/overlaps', {
    method: 'POST', headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify({ period: '24h', walletAddresses: SMART_MONEY_CANDIDATES.slice(0, 2).map(wallet => wallet.address) }),
  })),
};
let passed = 0;
try {
  for (const [name, call] of Object.entries(calls)) {
    clearSmartMoneyVerificationCache();
    logs.length = 0;
    const response = await call();
    assert.equal(response.status, 502, name);
    const payload = await response.json();
    assert.equal(typeof payload.error, 'string');
    assert.ok(!JSON.stringify({ payload, logs }).includes(secret), `${name}: upstream secret must not escape`);
    passed++;
  }
  mode = 'ready';
  clearSmartMoneyVerificationCache();
  await getVerifiedSmartMoneyWallets(key, true);
  mode = 'network-error';
  for (const name of ['metrics', 'activity', 'overlaps'] as const) {
    logs.length = 0;
    const response = await calls[name]();
    assert.equal(response.status, 502, name);
    assert.ok(!JSON.stringify({ payload: await response.json(), logs }).includes(secret), name);
    passed++;
  }
  mode = 'limited';
  for (const name of ['activity', 'overlaps'] as const) {
    assert.equal((await calls[name]()).status, 429, `${name}: retain provider rate limit status`);
    passed++;
  }
  mode = 'ready';
  const emptyActivity = await calls.activity();
  assert.equal(emptyActivity.status, 200);
  const activityBody = await emptyActivity.json();
  assert.deepEqual(activityBody.activities, []);
  assert.equal(activityBody.rawTransactions, 0);
  assert.equal(activityBody.historyComplete, true);
  passed++;
  const emptyOverlaps = await calls.overlaps();
  assert.equal(emptyOverlaps.status, 200);
  const overlapBody = await emptyOverlaps.json();
  assert.deepEqual(overlapBody.overlaps, []);
  assert.equal(overlapBody.coverage.rawTransactions, 0);
  passed++;
} finally {
  globalThis.fetch = originalFetch;
  console.error = originalError;
  console.warn = originalWarn;
  if (previousRpc === undefined) delete process.env.SOLANA_RPC_URL;
  else process.env.SOLANA_RPC_URL = previousRpc;
  clearSmartMoneyVerificationCache();
}
console.log(`Smart Money provider failure safety,429 and no-data checks passed: ${passed}`);
