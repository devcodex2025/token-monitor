import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PublicKey } from '@solana/web3.js';
import { ACCOUNT_SIZE, AccountLayout, AccountState, TOKEN_PROGRAM_ID } from '@solana/spl-token';
import { prepareJupiterBuildRequest } from '../lib/jupiterBuildRequest';
import { SWAP_FEE_AUTHORITY } from '../lib/jupiterFeePolicy';
import { fetchJupiterBuildQuote, JupiterBuildQuoteError } from '../lib/jupiterBuildQuote';

const now = 1_800_000_000_000;
const usdc = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const sol = 'So11111111111111111111111111111111111111112';
const account = new PublicKey(Uint8Array.from({ length: 32 }, (_, index) => index + 1)).toBase58();
function prepared() {
  const data = Buffer.alloc(ACCOUNT_SIZE);
  AccountLayout.encode({ mint: new PublicKey(usdc), owner: new PublicKey(SWAP_FEE_AUTHORITY), amount: 0n,
    delegateOption: 0, delegate: PublicKey.default, state: AccountState.Initialized,
    isNativeOption: 0, isNative: 0n, delegatedAmount: 0n, closeAuthorityOption: 0, closeAuthority: PublicKey.default }, data);
  return prepareJupiterBuildRequest({ inputMint: usdc, outputMint: sol, taker: SWAP_FEE_AUTHORITY, amount: '100000000', slippageBps: 50 },
    { mint: usdc, address: account }, { cluster: 'mainnet-beta', address: account, observedAt: now - 1000, contextSlot: 123,
      info: { data, owner: TOKEN_PROGRAM_ID, executable: false, lamports: 2039280, rentEpoch: 0 } }, now);
}
function quote() {
  return { inputMint: usdc, outputMint: sol, inAmount: '100000000', outAmount: '200000000', otherAmountThreshold: '199000000',
    slippageBps: 50, swapMode: 'ExactIn', transactionVersion: 0, priceImpactPct: '0.001',
    routePlan: [{ swapInfo: { inputMint: usdc, outputMint: sol, inAmount: '100000000', outAmount: '200000000' } }],
    swapInstruction: { data: 'PRIVATE_UNREVIEWED_INSTRUCTION' }, setupInstructions: [], rawSecret: 'PRIVATE_PROVIDER_DETAIL' };
}
test('single read-only GET returns only a non-executable quote summary', async () => {
  const request = prepared();
  let calls = 0;
  const fetcher: typeof fetch = async (url, options) => {
    calls++;
    assert.equal(url, request.url);
    assert.equal(options?.method, 'GET');
    assert.equal(options?.redirect, 'error');
    assert.equal(options?.cache, 'no-store');
    assert.ok(options?.signal);
    assert.equal(new Headers(options?.headers).get('x-api-key'), 'fake-test-key');
    return Response.json(quote());
  };
  const result = await fetchJupiterBuildQuote(request, { fetcher, now: () => now, apiKey: 'fake-test-key' });
  assert.equal(calls, 1);
  assert.equal(result.canSign, false);
  assert.equal(result.feeApplicationVerified, false);
  assert.equal(result.requestedFeeBps, 50);
  assert.equal(result.outAmount, '200000000');
  assert.equal(result.receivedAt, now);
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE_|swapInstruction|rawSecret|fake-test-key/);
});
test('forged,serialized,or expired preparation makes zero upstream calls', async () => {
  const request = prepared();
  let calls = 0;
  const fetcher: typeof fetch = async () => { calls++; return Response.json(quote()); };
  await assert.rejects(() => fetchJupiterBuildQuote({ ...request, url: 'https://example.invalid' }, { fetcher, now: () => now }));
  await assert.rejects(() => fetchJupiterBuildQuote(JSON.parse(JSON.stringify(request)), { fetcher, now: () => now }));
  await assert.rejects(() => fetchJupiterBuildQuote(request, { fetcher, now: () => now + 14000 }));
  assert.equal(calls, 0);
});
test('wrong amounts,mints,mode,version,min output,slippage or impact reject response', async () => {
  for (const changes of [{ inputMint: sol }, { inAmount: '100000001' }, { outAmount: '0' }, { outAmount: '18446744073709551616' },
    { otherAmountThreshold: '198999999' }, { otherAmountThreshold: '200000001' }, { slippageBps: 500 },
    { swapMode: 'ExactOut' }, { transactionVersion: 1 }, { priceImpactPct: 'NaN' }, { priceImpactPct: '0.051' },
    { routePlan: [] }, { routePlan: [null] }, { error: 'PRIVATE_PROVIDER_DETAIL' }]) {
    const request = prepared();
    await assert.rejects(() => fetchJupiterBuildQuote(request, { fetcher: async () => Response.json({ ...quote(), ...changes }), now: () => now }),
      (error: unknown) => error instanceof JupiterBuildQuoteError && !error.message.includes('PRIVATE'));
  }
});
test('429 preserves bounded reset hint and never retries or reads raw error body', async () => {
  let calls = 0;
  await assert.rejects(() => fetchJupiterBuildQuote(prepared(), { now: () => now, fetcher: async () => {
    calls++; return new Response('PRIVATE_PROVIDER_DETAIL', { status: 429, headers: { 'x-ratelimit-reset': String(now / 1000 + 30) } });
  } }), (error: unknown) => error instanceof JupiterBuildQuoteError && error.kind === 'rate_limited' && error.retryAt === now + 30000);
  assert.equal(calls, 1);
  for (const status of [401, 403, 500, 503]) {
    await assert.rejects(() => fetchJupiterBuildQuote(prepared(), { now: () => now, fetcher: async () => new Response('PRIVATE_PROVIDER_DETAIL', { status }) }),
      (error: unknown) => error instanceof JupiterBuildQuoteError && error.kind === 'unavailable' && !error.message.includes('PRIVATE'));
  }
});

test('recognized Jupiter routing errors are distinct from other HTTP 400 responses', async () => {
  for (const [body,kind] of [[{error:'Not tradable'},'no_route'], [{errorCode:'NO_ROUTES_FOUND'},'no_route'],
    [{error:'No routes found'},'no_route'],
    [{error:'PRIVATE_PROVIDER_DETAIL'},'unavailable']] as const) {
    await assert.rejects(() => fetchJupiterBuildQuote(prepared(), { now: () => now,
      fetcher: async () => Response.json(body,{status:400}) }),
    (error: unknown) => error instanceof JupiterBuildQuoteError && error.kind===kind && !error.message.includes('PRIVATE'));
  }
});
test('malformed JSON,wrong media type,and actual streamed oversize fail closed', async () => {
  for (const response of [new Response('{', { headers: { 'content-type': 'application/json' } }),
    new Response(JSON.stringify(quote()), { headers: { 'content-type': 'text/html' } }),
    new Response('x'.repeat(262145), { headers: { 'content-type': 'application/json' } })]) {
    await assert.rejects(() => fetchJupiterBuildQuote(prepared(), { now: () => now, fetcher: async () => response }), JupiterBuildQuoteError);
  }
});
test('timeout and transport errors stay generic; old snapshot is rejected after response', async (t) => {
  const controller = new AbortController();
  t.mock.method(AbortSignal, 'timeout', () => controller.signal);
  const timeout = setTimeout(() => controller.abort(), 10);
  try {
    await assert.rejects(() => fetchJupiterBuildQuote(prepared(), { now: () => now, fetcher: async () => new Promise<Response>(() => {}) }), JupiterBuildQuoteError);
  } finally { clearTimeout(timeout); }
  t.mock.restoreAll();
  await assert.rejects(() => fetchJupiterBuildQuote(prepared(), { now: () => now, fetcher: async () => { throw new Error('PRIVATE_PROVIDER_DETAIL'); } }),
    (error: unknown) => error instanceof JupiterBuildQuoteError && !error.message.includes('PRIVATE'));
  let clock = now;
  await assert.rejects(() => fetchJupiterBuildQuote(prepared(), { now: () => clock, fetcher: async () => { clock += 15000; return Response.json(quote()); } }),
    (error: unknown) => error instanceof JupiterBuildQuoteError && error.kind === 'expired');
});
test('deadline also cancels a stalled response body', async (t) => {
  const controller = new AbortController();
  t.mock.method(AbortSignal, 'timeout', () => controller.signal);
  let cancelled = false;
  const response = new Response(new ReadableStream({ cancel() { cancelled = true; return new Promise<void>(() => {}); } }), { headers: { 'content-type': 'application/json' } });
  const timeout = setTimeout(() => controller.abort(), 10);
  try {
    await assert.rejects(() => fetchJupiterBuildQuote(prepared(), { now: () => now, fetcher: async () => response }), JupiterBuildQuoteError);
    assert.equal(cancelled, true);
  } finally { clearTimeout(timeout); }
});
test('provider body cancellation cannot extend the request deadline', async () => {
  for (const [status, type, kind] of [[503, 'application/json', 'unavailable'], [429, 'application/json', 'rate_limited'],
    [200, 'text/html', 'invalid_response']] as const) {
    const response = new Response(new ReadableStream({ cancel() { return new Promise<void>(() => {}); } }), { status, headers: { 'content-type': type } });
    await assert.rejects(() => fetchJupiterBuildQuote(prepared(), { now: () => now, fetcher: async () => response }),
      (error: unknown) => error instanceof JupiterBuildQuoteError && error.kind === kind);
  }
});
