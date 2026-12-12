import assert from 'node:assert/strict';
import axios from 'axios';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'token-monitor-quote-'));
process.chdir(dir);

process.env.COINGECKO_PRO_API_KEY = 'test-key';
const originalGet = axios.get;
const originalNow = Date.now;
let now = 1_800_000_000_000;
let price = 12.34;
const mint = 'So11111111111111111111111111111111111111112';
Date.now = () => now;
axios.get = (async (url: string) => {
  if (url.includes('/simple/token_price/')) return { data: { [mint]: { usd: price } } };
  if (url.includes('/tokens/multi/')) return { data: { data: [{ id: `solana_${mint}`, type: 'token', attributes: { address: mint, name: 'Token', symbol: 'T', price_usd: String(price), market_cap_usd: '500', fdv_usd: '900' } }], included: [] } };
  throw new Error('Unexpected request');
}) as typeof axios.get;
const { getPortfolioQuote } = await import('../lib/portfolioQuotes');
const { clearCoinGeckoCache } = await import('../lib/coingecko');
try {
  const first = await getPortfolioQuote(mint);
  assert.ok(first);
  assert.equal(first.stale, false);
  assert.equal(first.marketCapUsdCents, 50000n);
  const fetchedAt = first.quoteTimestamp;
  now += 61_000;
  const cached = await getPortfolioQuote(mint, 60_000, false);
  assert.ok(cached);
  assert.equal(cached.quoteTimestamp, fetchedAt);
  assert.equal(cached.freshnessSeconds, 61);
  assert.equal(cached.stale, true, 'cached data must not become fresh again');
  const refreshed = await getPortfolioQuote(mint);
  assert.ok(refreshed);
  assert.equal(refreshed.stale, false);
  assert.equal(refreshed.quoteTimestamp, now, 'stale price is fetched again');
  clearCoinGeckoCache();
  price = 0.00001;
  const small = await getPortfolioQuote(mint);
  assert.ok(small);
  assert.equal(small.priceUsdUnits, 10_000_000n);
  assert.equal(small.legacyPriceAccurate, false, 'legacy cents must not be presented as an accurate sub-cent quote');
  console.log('Portfolio quote provenance, stale rejection and price precision checks passed');
} finally { axios.get = originalGet; Date.now = originalNow; fs.rmSync(dir, { recursive: true, force: true }); }
