import { test } from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';
import { stockChoices } from '../lib/tokenizedStocks';
import { clearCoinGeckoCache, resolveCoinGeckoConfig, setCachedValue } from '../lib/coingecko';

test('listing chart choices verifies issuer, ticker and RPC without any token quote requests', async t => {
  const mints = ['So11111111111111111111111111111111111111112', '11111111111111111111111111111111', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'];
  const coins = mints.map((solana, i) => ({ id: String(i), name: 'Company', symbol: 'A' + i + 'x', platforms: { solana } }));
  setCachedValue('cg:' + resolveCoinGeckoConfig().dataSource + ':coins_list', coins, 60000);
  t.after(clearCoinGeckoCache);
  const market = t.mock.method(axios, 'get', async () => { throw new Error('Unexpected quote request'); });
  const bytes = Buffer.alloc(82);
  bytes[45] = 1;
  const requests = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url.startsWith('https://api.xstocks.fi/')) return Response.json({
      products: coins.map((coin,i) => ({ symbol: i === 2 ? 'different' : coin.symbol,
        deployments: [{ network: 'Solana', address: mints[i] }] })),
      page: { currentPage: 1, totalPages: 1, totalItems: 3 },
    });
    assert.deepEqual(JSON.parse(String(init.body)).params[0], mints.slice(0,2));
    return Response.json({ result: { value: [{
      owner: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', data: [bytes.toString('base64'), 'base64'],
    },null] } });
  });
  const choices = await stockChoices();
  assert.deepEqual(choices.map(c => [c.mintAddress,c.underlyingTicker]), [[mints[0],'A0']]);
  assert.deepEqual(await stockChoices(), choices);
  assert.equal(requests.mock.callCount(),2);
  assert.equal(market.mock.callCount(),0);
});
