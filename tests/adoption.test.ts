import { test } from 'node:test';
import assert from 'node:assert/strict';
import { participation } from '../lib/adoption';
import type { TokenizedStock } from '../types/tokenizedStocks';

const listing = (volume24hUsd: number | null, stale = false, name = 'A') =>
  ({ volume24hUsd, stale, issuer: { name } } as TokenizedStock);
test('zero volume counts as measured, missing and stale values do not', () => {
  assert.deepEqual(participation([listing(2), listing(0), listing(null), listing(8, true)]),
    [{ issuer: 'A', total: 4, observed: 2, active: 1, percent: 50 }]);
});
test('issuer without observations has no percentage', () => {
  assert.deepEqual(participation([listing(1), listing(null, false, 'B')]).map(g => g.percent), [100, null]);
});
