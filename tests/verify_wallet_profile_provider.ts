import assert from 'node:assert/strict';
import axios, { AxiosError, AxiosHeaders } from 'axios';
import { NextRequest } from 'next/server';

process.env.COINGECKO_PRO_API_KEY = 'test-key';
const originalGet = axios.get;
let requests: string[] = [];
let rateLimited = false;
let malformedTransfers = false;
axios.get = (async (url: string) => {
  requests.push(url);
  if (rateLimited && url.includes('/trades')) {
    throw new AxiosError('rate limited', 'ERR_BAD_REQUEST', undefined, undefined, {
      data: {}, status: 429, statusText: 'Too Many Requests', headers: new AxiosHeaders(), config: { headers: new AxiosHeaders() },
    });
  }
  if (url.includes('/balances')) return { data: { data: { attributes: { wallet_address: wallet, total_holdings: 1, balances: [{ network: 'solana', address: 'mint-a', balance_raw: '12345678901234567890', balance: null, price_usd: null }], networks: [] } } } };
  if (url.includes('/pnl')) return { data: { data: { attributes: { total_tokens: 0, token_stats: [], networks: [] } } } };
  if (url.includes('/transfers')) return malformedTransfers ? { data: {} } : { data: { data: [], meta: { next_cursor: null } } };
  if (url.includes('/trades')) return { data: { data: [{ id: 'trade-a', attributes: { tx_hash: 'hash', volume_in_usd: '12.30' } }], meta: { next_cursor: 'next+cursor/=' } } };
  throw new Error('Unexpected request');
}) as typeof axios.get;
const wallet = 'vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg';
const { POST } = await import('../app/api/cg/wallet-profile/route');
const { clearCoinGeckoCache } = await import('../lib/coingecko');
const call = async (body: object) => {
  const response = await POST(new NextRequest('http://localhost/api/cg/wallet-profile', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }));
  return { status: response.status, payload: await response.json() };
};
try {
  const first = await call({ walletAddress: wallet });
  assert.equal(first.status, 200);
  assert.equal(first.payload.balances.data.balances[0].balanceRaw, '12345678901234567890');
  assert.equal(first.payload.balances.data.balances[0].priceUsd, null);
  assert.equal(first.payload.balances.cached, false);
  assert.equal(first.payload.trades.data.nextCursor, 'next+cursor/=');
  const fetchedAt = first.payload.balances.fetchedAt;
  requests = [];
  const second = await call({ walletAddress: wallet, section: 'balances' });
  assert.equal(second.payload.balances.cached, true);
  assert.equal(second.payload.balances.fetchedAt, fetchedAt);
  assert.equal(second.payload.balances.data.meta.generatedAt, fetchedAt);
  assert.equal(requests.length, 0);
  requests = [];
  await call({ walletAddress: wallet, section: 'balances', balancePage: 2 });
  assert.equal(requests.length, 1);
  assert.equal(new URL(requests[0]).searchParams.get('page'), '2');
  requests = [];
  await call({ walletAddress: wallet, section: 'pnl', pnlPage: 2 });
  assert.equal(new URL(requests[0]).searchParams.get('page'), '2');
  requests = [];
  await call({ walletAddress: wallet, section: 'trades', tradeCursor: 'next+cursor/=' });
  assert.equal(requests.length, 1);
  assert.equal(new URL(requests[0]).searchParams.get('cursor'), 'next+cursor/=');
  clearCoinGeckoCache();
  malformedTransfers = true;
  const partial = await call({ walletAddress: wallet });
  assert.equal(partial.payload.transfers.status, 'unavailable');
  assert.match(partial.payload.transfers.error, /incomplete/);
  assert.equal(partial.payload.trades.status, 'ready');
  malformedTransfers = false;
  clearCoinGeckoCache();
  requests = [];
  await Promise.all([call({ walletAddress: wallet, section: 'balances' }), call({ walletAddress: wallet, section: 'balances' })]);
  assert.equal(requests.length, 1, 'concurrent cache misses share the provider request');
  requests = [];
  rateLimited = true;
  const limited = await call({ walletAddress: wallet, section: 'trades' });
  assert.equal(limited.payload.trades.httpStatus, 429);
  assert.match(limited.payload.trades.error, /rate limit/i);
  const retry = await call({ walletAddress: wallet, section: 'transfers' });
  assert.equal(retry.payload.transfers.httpStatus, 429);
  assert.equal(requests.length, 1, 'cooldown prevents repeated upstream calls after 429');
  assert.equal((await call({ walletAddress: wallet, section: 'unknown' })).status, 400);
  assert.equal((await call({ walletAddress: wallet, section: 'balances', balancePage: 0 })).status, 400);
  console.log('Wallet provider cache, cursor, precision, isolated section and rate-limit checks passed');
} finally { axios.get = originalGet; }
