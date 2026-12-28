import assert from 'node:assert/strict';
import axios, { AxiosError, AxiosHeaders } from 'axios';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-public-quotes-'));
const originalDirectory = process.cwd();
const originalGet = axios.get;
const originalNow = Date.now;
const keys = ['COINGECKO_API_KEY', 'COINGECKO_PRO_API_KEY', 'COINGECKO_DEMO_API_KEY', 'COINGECKO_API_PLAN'];
const saved = keys.map(key => [key, process.env[key]] as const);
for (const key of keys) delete process.env[key];
process.chdir(directory);
const now = 1_800_000_000_000;
Date.now = () => now;
const mint = 'So11111111111111111111111111111111111111112';
let simpleTimestamp: number | null = now / 1000 - 10;
let onchainTimestamp: number | null = now / 1000 - 120;
let simpleStatus = 200;
let onchainStatus = 200;
const calls: string[] = [];
function unavailable(status: number) {
  return new AxiosError('Offline provider failure', 'ERR_BAD_RESPONSE', undefined, undefined, {
    data: {}, status, statusText: 'Offline fixture', headers: new AxiosHeaders({ 'retry-after': '60' }),
    config: { headers: new AxiosHeaders() },
  });
}
axios.get = (async (input: string, config?: { headers?: Record<string, string> }) => {
  const url = new URL(input);
  assert.equal(Object.keys(config?.headers ?? {}).some(key => /api[-_]key/i.test(key)), false);
  if (url.pathname.includes('/simple/token_price/')) {
    assert.equal(url.origin, 'https://api.coingecko.com');
    assert.equal(url.searchParams.get('include_last_updated_at'), 'true');
    calls.push('simple');
    if (simpleStatus !== 200) throw unavailable(simpleStatus);
    return { data: { [mint]: { usd: 12.34, last_updated_at: simpleTimestamp } } };
  }
  assert.equal(url.origin, 'https://api.geckoterminal.com');
  if (url.pathname.includes('/simple/networks/solana/token_price/')) {
    calls.push('onchain');
    if (onchainStatus !== 200) throw unavailable(onchainStatus);
    return { data: { data: { attributes: {
      token_prices: { [mint]: '12.35' },
      last_trade_timestamp: { [mint]: onchainTimestamp === null ? null : String(onchainTimestamp) },
    } } } };
  }
  assert.ok(url.pathname.includes('/tokens/multi/'), 'Unexpected offline request');
  calls.push('metadata');
  return { data: { data: [{ id: mint, type: 'token', attributes: {
    address: mint, name: 'Offline token fixture', symbol: 'FIX',
  } }], included: [] } };
}) as typeof axios.get;

try {
  const { clearCoinGeckoCache, fetchSimpleTokenPricesSolanaWithMeta, fetchSolanaOnchainPrices } = await import('../lib/coingecko');
  const { getPortfolioQuote } = await import('../lib/portfolioQuotes');
  function reset() { clearCoinGeckoCache(); calls.length = 0; }

  reset();
  const quote = await getPortfolioQuote(mint);
  assert.equal(quote?.stale, false, 'Public mode must try the available dated simple quote before accepting an old on-chain quote');
  assert.equal(quote?.quoteTimestamp, now - 10_000);
  assert.equal(quote?.dataSource, 'CoinGecko public API', 'Price attribution must follow the price, not GeckoTerminal metadata');
  assert.equal(quote?.priceUsdUnits, 12_340_000_000_000n);
  assert.equal(calls.filter(call => call === 'onchain').length, 0);

  reset();
  assert.deepEqual((await fetchSimpleTokenPricesSolanaWithMeta([mint])).prices, {});
  assert.equal(calls.length, 0, 'Other public wallet callers retain their existing no-simple-request default');
  await Promise.all(Array.from({ length: 5 }, () => fetchSimpleTokenPricesSolanaWithMeta([mint], false, true)));
  assert.equal(calls.filter(call => call === 'simple').length, 1, 'Concurrent keyless requests share the existing in-flight/cache path');
  await fetchSimpleTokenPricesSolanaWithMeta([mint], false, true);
  assert.equal(calls.filter(call => call === 'simple').length, 1);

  reset(); simpleStatus = 429; onchainTimestamp = now / 1000 - 15;
  const fallback = await getPortfolioQuote(mint);
  assert.equal(fallback?.stale, false, 'CoinGecko rate limit must not suppress healthy GeckoTerminal');
  assert.equal(fallback?.dataSource, 'GeckoTerminal public API');
  assert.equal(fallback?.quoteTimestamp, now - 15_000);
  await fetchSimpleTokenPricesSolanaWithMeta([mint], true, true);
  assert.equal(calls.filter(call => call === 'simple').length, 1, '429 enters cooldown without retries');

  reset(); simpleStatus = 200; onchainStatus = 429;
  await assert.rejects(fetchSolanaOnchainPrices([mint], true));
  assert.equal((await fetchSimpleTokenPricesSolanaWithMeta([mint], true, true)).prices[mint]?.usd, 12.34,
    'GeckoTerminal rate limit must not suppress healthy keyless CoinGecko');
  await assert.rejects(fetchSolanaOnchainPrices([mint], true));
  assert.equal(calls.filter(call => call === 'onchain').length, 1);

  reset(); simpleStatus = 403; onchainStatus = 200;
  assert.equal((await getPortfolioQuote(mint))?.dataSource, 'GeckoTerminal public API', 'Unavailable simple endpoint retains existing fallback');
  reset(); onchainStatus = 403;
  assert.equal(await getPortfolioQuote(mint), null, 'Two unavailable sources cannot fabricate a price');

  reset(); simpleStatus = 200; onchainStatus = 200;
  simpleTimestamp = now / 1000 - 120; onchainTimestamp = now / 1000 - 180;
  const stale = await getPortfolioQuote(mint);
  assert.equal(stale?.stale, true);
  assert.equal(stale?.quoteTimestamp, now - 120_000, 'Refetch does not refresh provider time');
  reset(); simpleTimestamp = null; onchainTimestamp = null;
  assert.equal(await getPortfolioQuote(mint), null, 'Undated data is not executable');
  reset(); simpleTimestamp = now / 1000 + 60; onchainTimestamp = now / 1000 + 60;
  assert.equal(await getPortfolioQuote(mint), null, 'Future provider dates are rejected');
  console.log('Keyless dated quotes, source attribution, cache/coalescing, independent 429 cooldowns and unavailable/stale/undated/future boundaries passed');
} finally {
  axios.get = originalGet;
  Date.now = originalNow;
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
  process.chdir(originalDirectory);
  fs.rmSync(directory, { recursive: true, force: true });
}
