import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'token-monitor-owner-'));
process.chdir(directory);
const { addStockWatchlistItem, listStockWatchlistItems, removeStockWatchlistItem, createStockAlert, listStockAlerts } = await import('../lib/stocksDb');
try {
  addStockWatchlistItem('user:alice', 'mint-a', 'Asset A');
  addStockWatchlistItem('user:bob', 'mint-b', 'Asset B');
  assert.deepEqual(listStockWatchlistItems('user:alice').map(x => x.mintAddress), ['mint-a']);
  assert.equal(removeStockWatchlistItem('user:bob', 'mint-a'), false);
  assert.equal(listStockWatchlistItems('user:alice').length, 1);
  createStockAlert({ guestId: 'user:alice', mintAddress: 'mint-a', issuerSlug: null, alertType: 'price_threshold', thresholdValue: 5, cooldownMinutes: 60 });
  assert.equal(listStockAlerts('user:alice').length, 1);
  assert.equal(listStockAlerts('user:bob').length, 0);
  console.log('Personal data ownership checks passed');
} finally {
  fs.rmSync(directory, { recursive: true, force: true });
}
