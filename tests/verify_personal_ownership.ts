import { localDatabase } from './localDatabase';
const cleanup = await localDatabase();
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'token-monitor-owner-'));
const originalDirectory = process.cwd();
process.chdir(directory);
const { addStockWatchlistItem, listStockWatchlistItems, removeStockWatchlistItem, createStockAlert, listStockAlerts } = await import('../lib/stocksDb');
try {
  await addStockWatchlistItem('user:alice', 'mint-a', 'Asset A');
  await addStockWatchlistItem('user:bob', 'mint-b', 'Asset B');
  assert.deepEqual((await listStockWatchlistItems('user:alice')).map(x => x.mintAddress), ['mint-a']);
  assert.equal(await removeStockWatchlistItem('user:bob', 'mint-a'), false);
  assert.equal((await listStockWatchlistItems('user:alice')).length, 1);
  await createStockAlert({ guestId: 'user:alice', mintAddress: 'mint-a', issuerSlug: null, alertType: 'price_threshold', thresholdValue: 5, cooldownMinutes: 60 });
  assert.equal((await listStockAlerts('user:alice')).length, 1);
  assert.equal((await listStockAlerts('user:bob')).length, 0);
  console.log('Personal data ownership checks passed');
} finally {
  process.chdir(originalDirectory);
  await cleanup();
  fs.rmSync(directory, { recursive: true, force: true });
}
