import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import axios from 'axios';
import { NextRequest } from 'next/server';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'token-monitor-metadata-'));
process.env.TOKEN_MONITOR_DATA_DIR = dir;
process.env.COINGECKO_PRO_API_KEY = 'test-key';
process.env.HELIUS_API_KEY = 'test-helius';
const mint = 'So11111111111111111111111111111111111111112';
const get = axios.get; const post = axios.post;
let partial = false; let providerFailure = false; let heliusCalls = 0;
axios.get = (async () => {
  if (providerFailure) throw new Error('provider unavailable');
  return { data: { data: [{ type: 'token', id: `solana_${mint}`, attributes: { address: mint, name: 'Wrapped SOL', symbol: 'SOL', decimals: 9, image_url: partial ? null : 'https://example.org/token.png' } }], included: [] } };
}) as typeof axios.get;
axios.post = (async () => { heliusCalls++; return { data: { result: { content: { metadata: { name: 'Wrapped SOL', symbol: 'SOL' }, links: { image: 'https://example.org/helius.png' } }, token_info: { decimals: 9 } } }, headers: {} }; }) as typeof axios.post;
const { GET } = await import('../app/api/token-info/route');
const { clearCoinGeckoCache } = await import('../lib/coingecko');
const call = async () => { const response = await GET(new NextRequest(`http://localhost/api/token-info?address=${mint}`)); return { status: response.status, body: await response.json() }; };
try {
  const first = await call();
  assert.equal(first.status, 200); assert.equal(first.body.source, 'coingecko-pro'); assert.equal(first.body.decimals, 9); assert.equal(heliusCalls, 0);
  assert.ok(first.body.fetchedAt > 0);
  clearCoinGeckoCache(); partial = true;
  const fallback = await call();
  assert.equal(fallback.body.source, 'helius'); assert.equal(fallback.body.image, 'https://example.org/helius.png'); assert.equal(heliusCalls, 1);
  clearCoinGeckoCache(); providerFailure = true;
  assert.equal((await call()).body.source, 'helius');
  assert.equal((await GET(new NextRequest('http://localhost/api/token-info?address=invalid'))).status, 400);
  console.log('CoinGecko metadata mapping, partial-data fallback and provider-error checks passed');
} finally { axios.get = get; axios.post = post; fs.rmSync(dir, { recursive: true, force: true }); }
