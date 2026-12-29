import { test } from 'node:test';
import assert from 'node:assert/strict';
import { distribution } from '../lib/stockAnalytics';
import type { TokenizedStock } from '../types/tokenizedStocks';

test('empty catalogs have no shares', () => {
  assert.deepEqual(distribution([], a => a.category), []);
});
test('uses all listings including unknowns and ranks by count', () => {
  const assets = [' ', 'A', 'A', 'A'].map(name => ({ issuer: { name } })) as TokenizedStock[];
  assert.deepEqual(distribution(assets, a => a.issuer.name), [
    { label: 'A', count: 3, share: 75 },
    { label: 'Unknown', count: 1, share: 25 },
  ]);
});
