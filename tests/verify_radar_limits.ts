import assert from 'node:assert/strict';
import axios, { AxiosError, AxiosHeaders } from 'axios';
import { NextRequest } from 'next/server';
import { PublicKey } from '@solana/web3.js';
import { cgRequest } from '../lib/cgHttp';
import { clearCoinGeckoCache, RADAR_CACHE_TTL_MS } from '../lib/coingecko';

delete process.env.DATABASE_URL;
const originalGet = axios.get;
const originalNow = Date.now;
let clock = 1800000000000;
Date.now = () => clock;
const calls: string[] = [];
let failures: number[] = [];
let retry: string | undefined;
axios.get = (async (url: string) => {
  calls.push(url);
  const status = failures.shift();
  if (status) throw new AxiosError('upstream', undefined, undefined, undefined, {
    data: {}, status, statusText: 'upstream', headers: retry ? { 'retry-after': retry } : {},
    config: { headers: new AxiosHeaders() },
  });
  const data = url.includes('/multi/') ? decodeURIComponent(new URL(url).pathname.split('/').pop()!)
    .split(',').map(address => ({ attributes: { address } })) : [];
  return { data: { data } };
}) as typeof axios.get;
const req = (query = '') => new NextRequest('http://localhost/?' + query);
try {
  for (const [header, seconds] of [['0', 1], ['900', 300], [undefined, 60], ['invalid', 60],
    [new Date(clock + 7_000).toUTCString(), 7]] as const) {
    clock = 1800000000000;
    clearCoinGeckoCache();
    retry = header;
    failures = [429];
    calls.length = 0;
    const first = await cgRequest(req(), 'new');
    assert.equal(first.status, 429);
    assert.equal(first.headers.get('retry-after'), String(seconds));
    assert.equal(first.headers.get('cache-control'), 'no-store');
    clock += seconds * 1000 - 1;
    const limited = await cgRequest(req('refresh=1'), 'trending');
    assert.equal(limited.status, 429);
    assert.equal(limited.headers.get('retry-after'), '1');
    assert.equal(calls.length, 1);
    clock++;
    assert.equal((await cgRequest(req(), 'new')).status, 200);
    assert.equal(calls.length, 2);
  }
  clock += RADAR_CACHE_TTL_MS;
  failures = [429];
  const stale = await cgRequest(req(), 'new');
  assert.equal((await stale.json()).meta.stale, true);
  assert.equal((await cgRequest(req('refresh=1'), 'new')).status, 429);
  clearCoinGeckoCache();
  calls.length = 0;
  failures = [503, 502];
  await Promise.all([cgRequest(req(), 'trending'), cgRequest(req(), 'trending')]);
  assert.equal(calls.length, 3);
  failures = [403];
  assert.equal((await cgRequest(req('refresh=1'), 'new')).status, 403);
  assert.equal(calls.length, 4);
  const addresses = Array.from({ length: 91 }, (_,i) => new PublicKey(new Uint8Array(32).fill(i + 1)).toBase58());
  assert.equal((await cgRequest(req(), 'multi', addresses.join(','))).status, 400);
  calls.length = 0;
  const batch = addresses.slice(0, 61);
  const response = await cgRequest(req(), 'multi', [...batch, batch[0]].join(','));
  assert.equal((await response.json()).data.length, 61);
  assert.deepEqual(calls.map(url => decodeURIComponent(url).split(',').length), [30,30,1]);
  await cgRequest(req(), 'multi', batch.reverse().join(','));
  assert.equal(calls.length, 3);
  console.log('429 boundaries, stale cache, backoff, coalescing and multi batching passed');
} finally { axios.get = originalGet; Date.now = originalNow; clearCoinGeckoCache(); }
