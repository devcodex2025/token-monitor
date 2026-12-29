import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stockReturns } from '../lib/stockReturns';
import { referencePairs } from '../lib/stockSessions';
const bars = [10,12,15].map((price,i) => ({ time: Date.parse('2026-12-28T15:00:00Z') + i * 900000, price, volume: 10 }));
const data = referencePairs(bars,'ABC','ABC,2026-12-28T15:30:00Z,40\nABC,2026-12-28T15:00:00Z,50').pairs;
test('skips unmatched closes and compares both assets on identical endpoints', () => {
  const { total, intervals } = stockReturns([...data].reverse());
  assert.equal(intervals.length,1);
  assert.equal(total?.from,bars[0].time);
  assert.equal(total?.to,bars[2].time);
  assert.equal(total?.token,50);
  assert.equal(total?.equity.toFixed(2),'-20.00');
  assert.equal(total?.spread.toFixed(2),'70.00');
});
test('no comparison without two distinct matched endpoints', () => {
  for (const pairs of [[],data.slice(0,1),[data[0],data[0]]]) {
    assert.deepEqual(stockReturns(pairs),{total:null,intervals:[]});
  }
});
