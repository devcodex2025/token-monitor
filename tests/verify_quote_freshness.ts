import assert from 'node:assert/strict';
import axios from 'axios';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PublicKey } from '@solana/web3.js';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'token-monitor-quote-'));
const originalDirectory = process.cwd();
process.chdir(dir);

process.env.COINGECKO_PRO_API_KEY = 'test-key';
const originalFetch = globalThis.fetch;
const originalGet = axios.get;
const originalNow = Date.now;
let now = 1_800_000_000_000;
let price = 12.34;
let simplePriceOverride: number | undefined;
let simpleTimestamp: number | null | undefined;
let onchainTimestamp: number | null | undefined;
const timestampOverrides = new Map<string, number>();
const marketBatchSizes: number[] = [];
const simpleBatchSizes: number[] = [];
const mint = 'So11111111111111111111111111111111111111112';
Date.now = () => now;
axios.get = (async (url: string) => {
  const parsed = new URL(url);
  if (url.includes('/simple/token_price/')) {
    const addresses = parsed.searchParams.get('contract_addresses')!.split(',');
    assert.equal(parsed.searchParams.get('include_last_updated_at'), 'true');
    simpleBatchSizes.push(addresses.length);
    return { data: Object.fromEntries(addresses.map(address => [address, {
      usd: simplePriceOverride ?? price,
      last_updated_at: timestampOverrides.get(address) ?? (simpleTimestamp === undefined ? now / 1000 : simpleTimestamp),
    }])) };
  }
  if (url.includes('/simple/networks/solana/token_price/')) {
    assert.equal(parsed.searchParams.get('include_inactive_source'), 'true');
    const addresses = decodeURIComponent(parsed.pathname.split('/').at(-1)!).split(',');
    return { data: { data: { attributes: {
      token_prices: Object.fromEntries(addresses.map(address => [address, String(price)])),
      last_trade_timestamp: Object.fromEntries(addresses.map(address => [address,
        onchainTimestamp === null ? null : String(onchainTimestamp ?? Math.floor(now / 1000))])),
    } } } };
  }
  if (url.includes('/tokens/multi/')) {
    const addresses = decodeURIComponent(parsed.pathname.split('/').at(-1)!).split(',');
    marketBatchSizes.push(addresses.length);
    return { data: { data: addresses.map((address) => ({
      id: `solana_${address}`,
      type: 'token',
      attributes: { address, name: 'Token', symbol: 'T', price_usd: String(price), market_cap_usd: '500', fdv_usd: '900' },
    })), included: [] } };
  }
  throw new Error('Unexpected request');
}) as typeof axios.get;
const { getAllocationQuotes, getPortfolioQuote, getPortfolioImportQuotes } = await import('../lib/portfolioQuotes');
const { clearCoinGeckoCache } = await import('../lib/coingecko');
try {
  const first = await getPortfolioQuote(mint);
  assert.ok(first);
  assert.equal(first.stale, false);
  assert.equal(first.marketCapUsdCents, 50000n);
  const fetchedAt = first.quoteTimestamp;
  onchainTimestamp = fetchedAt / 1000;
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
  onchainTimestamp = undefined;
  clearCoinGeckoCache();
  price = 0.00001;
  const small = await getPortfolioQuote(mint);
  assert.ok(small);
  assert.equal(small.priceUsdUnits, 10_000_000n);
  assert.equal(small.legacyPriceAccurate, false, 'legacy cents must not be presented as an accurate sub-cent quote');
  marketBatchSizes.length = 0;
  simpleBatchSizes.length = 0;
  const mints = Array.from({ length: 50 }, (_, index) => {
    const bytes = new Uint8Array(32);
    bytes[31] = index + 1;
    return new PublicKey(bytes).toBase58();
  });
  const batch = await getPortfolioImportQuotes(mints);
  assert.deepEqual(marketBatchSizes, [30, 20]);
  assert.deepEqual(simpleBatchSizes, [30, 20]);
  assert.equal(batch.size, 50);
  assert.ok([...batch.values()].every((quote) => !quote.stale && quote.quoteTimestamp === now));
  simplePriceOverride = 0;
  const fallback = await getPortfolioImportQuotes([mint]);
  assert.equal(fallback.get(mint)?.priceUsdUnits, 10_000_000n, 'an invalid simple quote can fall back to a valid on-chain USD quote');
  assert.equal(fallback.get(mint)?.dataSource, 'CoinGecko Onchain');
  price = 0;
  assert.equal((await getPortfolioImportQuotes([mint])).has(mint), false, 'invalid upstream prices must not be replaced with estimates');
  price = 12.34;
  simplePriceOverride = undefined;
  const fromProvider = now / 1000 - 120;
  simpleTimestamp = fromProvider;
  onchainTimestamp = fromProvider - 20;
  clearCoinGeckoCache();
  const stale = await getPortfolioQuote(mint);
  assert.equal(stale?.quoteTimestamp, fromProvider * 1000);
  assert.equal(stale?.stale, true, 'refetching an old quote cannot make it fresh');
  assert.equal((await getPortfolioImportQuotes([mint])).get(mint)?.stale, true);
  onchainTimestamp = now / 1000 - 20;
  assert.equal((await getPortfolioImportQuotes([mint])).get(mint)?.quoteTimestamp, now - 20_000);
  simpleTimestamp = null;
  onchainTimestamp = null;
  assert.equal((await getPortfolioImportQuotes([mint])).has(mint), false, 'untimed token metadata cannot become a quote');
  simpleTimestamp = now / 1000 + 60;
  assert.equal((await getPortfolioImportQuotes([mint])).has(mint), false, 'future dates are rejected');
  simpleTimestamp = undefined;
  timestampOverrides.set(mints[0], fromProvider);
  const mixed = await getPortfolioImportQuotes(mints.slice(0, 2));
  assert.equal(mixed.get(mints[0])?.stale, true);
  assert.equal(mixed.get(mints[1])?.stale, false, 'each address keeps its own provider timestamp');
  simpleBatchSizes.length = 0;
  timestampOverrides.set(mints[0], now / 1000 - 1440);
  timestampOverrides.set(mints[1], now / 1000 - 3600);
  timestampOverrides.set(mints[2], now / 1000 + 1);
  const ibm = 'XspwhyYPdWVM8XBHZnpS9hgyag9MKjLRyE3tVfmCbSr';
  const asml = 'XshuHQ6o6SVpUNawvnnTMxsZ4tacZsNgVCLorv7TkFq';
  const requested: string[] = [];
  const references: Record<string, unknown> = {};
  globalThis.fetch = async url => {
    requested.push(String(url));
    return Response.json(references);
  };
  const allocation = await getAllocationQuotes(mints, true);
  assert.deepEqual(simpleBatchSizes, [30, 20]);
  assert.equal(allocation.size, 48);
  assert.equal(allocation.get(mints[0])?.stale, true);
  assert.equal(allocation.has(mints[1]), false);
  assert.equal(allocation.has(mints[2]), false);
  assert.equal((await getAllocationQuotes(mints.slice(0, 4), false)).size, 1);
  assert.deepEqual(requested, ['https://api.jup.ag/price/v3?ids=' + mints.slice(1,3).join(',')]);
  for (const address of [ibm, asml]) timestampOverrides.set(address, now / 1000 - 86400);
  const stock = {id:'xstocks', updatedAt:new Date(now - 90000).toISOString(), price:284.3};
  references[ibm] = {usdPrice:280,stockData:stock};
  references[asml] = {usdPrice:1464,stockData:{...stock,price:1375}};
  const estimates = await getAllocationQuotes([ibm,asml,mints[3]],true);
  assert.equal(estimates.size,3);
  assert.equal(estimates.get(ibm)?.priceUsdUnits,284300000000000n);
  assert.equal(estimates.get(asml)?.priceUsdUnits,1375000000000000n);
  assert.equal(estimates.get(ibm)?.reference,true);
  assert.equal(estimates.get(ibm)?.quoteTimestamp,now-90000);
  assert.equal(requested[1],'https://api.jup.ag/price/v3?ids='+ibm+','+asml);
  assert.equal((await getPortfolioQuote(ibm))?.stale,true);
  for (const invalid of [{price:0},{id:'other'},{updatedAt:null},{updatedAt:new Date(now+1).toISOString()},{updatedAt:new Date(now-3600000).toISOString()}]) {
    references[ibm] = {usdPrice:280,stockData:{...stock,...invalid}};
    assert.equal((await getAllocationQuotes([ibm],true)).size,0);
  }
  globalThis.fetch = async () => {throw new Error('offline')};
  assert.equal((await getAllocationQuotes([ibm,mints[3]],true)).size,1);
  onchainTimestamp = now / 1000 - 30;
  assert.equal((await getAllocationQuotes([mints[0]], true)).get(mints[0])?.quoteTimestamp, now - 30000);
  console.log('Portfolio quote freshness uses per-asset provider timestamps, with dated on-chain fallback and 50-position batching');
} finally {
  globalThis.fetch = originalFetch;
  axios.get = originalGet;
  Date.now = originalNow;
  process.chdir(originalDirectory);
  fs.rmSync(dir, { recursive: true, force: true });
}
