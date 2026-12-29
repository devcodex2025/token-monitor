import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closedBars, quarter, referencePairs } from '../lib/stockSessions';
const stamp = '2026-12-28T21:00:00Z';
const time = Date.parse(stamp);
const bars = [{ time, price: 110, volume: 50 },{ time: time + quarter, price: 111, volume: 55 }];
test('uses exact regular closes only, with no stale reference carry', () => {
  const result = referencePairs(bars,'ABC','ticker,utc,usd\nABC,'+stamp+',100\nABC,2026-12-28T21:15:00Z,111\nABC,2026-12-28T20:59:59Z,110');
  assert.equal(result.rejected,2);
  assert.equal(result.pairs.length,1);
  assert.equal(result.pairs[0].gap.toFixed(2),'10.00');
});
test('blocks ticker mismatch, non-UTC, non-positive prices and duplicates', () => {
  const row = 'ABC,' + stamp + ',1';
  for (const bad of [row+'\n'+row,row.replace('ABC','XYZ'),row.replace('Z',''),row+'e2',row.replace(',1',',0')]) {
    assert.throws(() => referencePairs(bars,'ABC',bad));
  }
});
test('provider bar timestamp is the start, only unique traded closed bars survive', () => {
  const row: [number,number,number,number,number,number] = [(time-quarter)/1000,100,110,99,110,50];
  assert.deepEqual(closedBars([row],time),bars.slice(0,1));
  assert.deepEqual(closedBars([row,row],time),[]);
  assert.deepEqual(closedBars([row],time-1),[]);
  assert.deepEqual(closedBars([row],time+7*86400000),[]);
  assert.deepEqual(closedBars([[row[0],1,2,1,2,0]],time),[]);
});
