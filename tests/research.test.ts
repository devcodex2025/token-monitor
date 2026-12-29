import { test } from 'node:test';
import assert from 'node:assert/strict';
import { research } from '../lib/research';
import type { AccumulationSignalItem } from '../types/coingecko';
const sample = (n: number, valid = true) => ({ metrics: {
  availability: { volume24h: valid, priceDrift6h: valid, flow1h: valid },
  priceDrift6hPct: n, volume24hUsd: Math.abs(n), h1Buys: 3, h1Sells: 5,
} } as AccumulationSignalItem);
test('reports median, volume leader and signed flow only with source coverage', () => {
  const r = research([sample(-8),sample(2),sample(100,false)]);
  assert.equal(r.median,-3);
  assert.equal(r.measured[0].volume,8);
  assert.equal(r.flow.length,2);
  assert.equal(r.flow[0].flow,-2);
});
test('empty, odd and zero samples', () => {
  assert.equal(research([]).median,null);
  assert.equal(research([sample(2),sample(0),sample(-3)]).median,0);
  assert.equal(research([sample(0)]).measured.length,1);
});
