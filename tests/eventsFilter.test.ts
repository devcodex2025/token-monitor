import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterEvents, type MarketEvent } from '../lib/marketEvents';

const sample = [{ severity: 'risk', tokenSymbol: 'SOL', tokenAddress: 'AbC', poolAddress: 'Pool' }] as MarketEvent[];
test('combines severity with trimmed symbol search', () => {
  assert.deepEqual(filterEvents(sample, 'risk', ' sol '), sample);
  assert.deepEqual(filterEvents(sample, 'watch', 'sol'), []);
});
test('addresses preserve case and empty filters preserve order', () => {
  for (const query of ['', 'AbC', 'Pool']) assert.deepEqual(filterEvents(sample, '', query), sample);
  assert.deepEqual(filterEvents(sample, '', 'abc'), []);
});
