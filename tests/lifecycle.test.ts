import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchingPool, tokenLifecycle } from '../lib/tokenLifecycle';
import type { CgOhlcvTuple, CgPoolResource } from '../types/coingecko';

const day = 86400;
const now = 14 * day * 1000 + 10000;
const week = Array.from({ length: 7 }, (_, i): CgOhlcvTuple => [(7 + i) * day, 2, 4, 1, 3, 5]);

test('compares the opening to the closing price of completed UTC buckets', () => {
  const result = tokenLifecycle([...week].reverse(), '7d', now);
  assert.deepEqual(result.summary, { change: 50, belowPeak: -25, volume: 35 });
  assert.equal(result.slots[0].time, 7 * day);
  assert.equal(result.end, 14 * day);
  assert.equal(result.floor, 1);
});
test('current, invalid, misaligned, old and duplicate candles cannot fill a gap', () => {
  const rows: CgOhlcvTuple[] = [...week.slice(1), week[1], [7 * day, 2, 1, 2, 3, 5],
    [7 * day, 1, 2, 1, 2, -1], [7 * day, 1, 2, 1, NaN, 4],
    [7 * day + 1, 1, 2, 1, 2, 4], [14 * day, 2, 4, 1, 3, 5], [6 * day, 2, 4, 1, 3, 5]];
  const result = tokenLifecycle(rows, '7d', now);
  assert.equal(result.received, 6);
  assert.equal(result.summary, null);
  assert.equal(result.slots[0].candle, null);
});
test('conflicting values are omitted even when one is repeated', () => {
  const result = tokenLifecycle([...week, [7 * day, 2, 4, 1, 1, 5], week[0]], '7d', now);
  assert.equal(result.summary, null);
  assert.equal(result.received, 6);
});
test('empty and hourly windows use correct boundaries', () => {
  assert.equal(tokenLifecycle([], '30d', now).slots.length, 30);
  const report = tokenLifecycle([], '24h', now);
  assert.equal(report.end - report.start, day);
  assert.equal(report.slots.length, 24);
  assert.equal(report.peak, null);
});
test('both sides of a Solana pool are eligible, unrelated mints are excluded', () => {
  const pools = ['eth_X', 'solana_Y', 'solana_X'].map(id => ({
    attributes: { address: id }, relationships: { quote_token: { data: { id } } },
  })) as CgPoolResource[];
  assert.equal(matchingPool(pools, 'X', now), pools[2]);
  assert.equal(matchingPool(pools, 'x', now), undefined);
});
test('an established, active market beats a new pool with incomplete history', () => {
  const pools = [1000, 10, 20].map((volume, i) => ({
    attributes: { address: String(i), pool_created_at: new Date(i ? 0 : now + 1).toISOString(), volume_usd: { h24: volume } },
    relationships: { base_token: { data: { id: 'solana_X' } } },
  })) as CgPoolResource[];
  assert.equal(matchingPool(pools, 'X', now), pools[2]);
});
