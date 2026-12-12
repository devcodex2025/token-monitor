import assert from 'node:assert/strict';
import { rankStockChanges } from '../lib/stockAnalytics';
import { getBasePoolChanges } from '../lib/tokenizedStocks';
import type { CgPoolResource } from '../types/coingecko';
import type { TokenizedStock } from '../types/tokenizedStocks';
const assets = Array.from({ length: 15 }, (_, index) => ({ mintAddress: `mint-${index}`, change24hPct: index - 7 } as TokenizedStock));
const result = rankStockChanges(assets, 3);
assert.deepEqual(result.gainers.map((asset) => asset.change24hPct), [7, 6, 5]);
assert.deepEqual(result.losers.map((asset) => asset.change24hPct), [-7, -6, -5]);
console.log('Stock gainers and losers are ranked over the full covered sample');

const pool = (mint: string, reserve: string, h24: string): CgPoolResource => ({ id: reserve, type: 'pool', attributes: { address: reserve, name: 'Pair', reserve_in_usd: reserve, price_change_percentage: { h24 } }, relationships: { base_token: { data: { id: `solana_${mint}`, type: 'token' } } } });
assert.equal(getBasePoolChanges('mint', [pool('other', '5000', '99'), pool('mint', '200', '-2'), pool('mint', '100', '12')]).h24, -2);
assert.equal(getBasePoolChanges('missing', [pool('other', '5000', '99')]).h24, null);
