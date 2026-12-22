import { localDatabase } from './localDatabase';
const cleanup = await localDatabase();
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import axios from 'axios';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'token-monitor-alerts-'));
const originalDirectory = process.cwd();
process.chdir(dir);
process.env.COINGECKO_PRO_API_KEY = 'test-key';
const db = await import('../lib/stocksDb');
const { runPriceAlertCycle } = await import('../lib/priceAlertWorker');
const owner = 'user:alice';
const mint = 'mint-a';
const rule = await db.createStockAlert({ guestId: owner, mintAddress: mint, issuerSlug: null, alertType: 'price_above', thresholdValue: 5, cooldownMinutes: 5 });
const at = 1_800_000_000_000;
const quote = (priceUsd: number, observedAt: number) => ({ mintAddress: mint, priceUsd, observedAt, source: 'coingecko-pro' });
try {
  assert.equal(await db.recordPriceAlertEvents(owner, [quote(4, at)], at), 0);
  assert.equal(await db.recordPriceAlertEvents(owner, [quote(5, at - 181_000)], at), 0, 'stale data must not trigger');
  assert.equal(await db.recordPriceAlertEvents('user:bob', [quote(6, at)], at), 0, 'other users cannot trigger this rule');
  assert.equal(await db.recordPriceAlertEvents(owner, [quote(6, at)], at), 1);
  assert.equal(await db.recordPriceAlertEvents(owner, [quote(6, at + 1_000)], at + 1_000), 0, 'cooldown suppresses duplicate events');
  assert.equal(await db.recordPriceAlertEvents(owner, [quote(6, at + 301_000)], at + 301_000), 1);
  assert.equal((await db.listStockAlertEvents(owner)).length, 2);
  assert.equal((await db.listStockAlertEvents('user:bob')).length, 0);
  assert.equal(await db.deleteStockAlert('user:bob', rule), false);
  assert.equal(await db.deleteStockAlert(owner, rule), true);
  await db.createStockAlert({ guestId: 'guest:abc', mintAddress: mint, issuerSlug: null, alertType: 'price_below', thresholdValue: 2, cooldownMinutes: 5 });
  assert.equal(await db.recordPriceAlertEvents('guest:abc', [quote(1, at)], at), 1);
  await db.mergeGuestStockData('guest:abc', owner);
  assert.equal((await db.listStockAlerts('guest:abc')).length, 0);
  assert.equal((await db.listStockAlertEvents('guest:abc')).length, 0);
  assert.equal((await db.listStockAlertEvents(owner)).length, 3);
  await db.createStockAlert({ guestId: 'user:bob', mintAddress: 'mint-x', issuerSlug: null, alertType: 'price_above', thresholdValue: 5, cooldownMinutes: 5 });
  const originalGet = axios.get;
  axios.get = (async () => ({ data: { data: [{ id: 'mint-x', type: 'token', attributes: { address: 'mint-x', price_usd: '10' } }], included: [] } })) as typeof axios.get;
  try {
    const cycle = await runPriceAlertCycle();
    assert.equal(cycle.created, 1);
    assert.equal((await db.listStockAlertEvents('user:bob')).length, 1);
    assert.equal((await runPriceAlertCycle()).created, 0);
  } finally { axios.get = originalGet; }
  console.log('Price thresholds, worker, freshness, cooldown, owner isolation and guest migration checks passed');
} finally {
  process.chdir(originalDirectory);
  await cleanup();
  fs.rmSync(dir, { recursive: true, force: true });
}
