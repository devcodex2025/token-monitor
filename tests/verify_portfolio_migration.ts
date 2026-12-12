import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'token-monitor-migration-'));
process.env.TOKEN_MONITOR_DATA_DIR = dir;
const old = new Database(path.join(dir, 'demo-portfolios.sqlite'));
old.exec(`CREATE TABLE demo_portfolio_positions (id TEXT PRIMARY KEY, portfolio_id TEXT, session_id TEXT, average_entry_price_cents TEXT);
  CREATE TABLE demo_portfolio_orders (id TEXT PRIMARY KEY, portfolio_id TEXT, status TEXT, expires_at INTEGER, limit_price_cents TEXT, stop_price_cents TEXT);
  CREATE TABLE demo_portfolio_trades (id TEXT PRIMARY KEY, portfolio_id TEXT, executed_at INTEGER, execution_price_cents TEXT);
  INSERT INTO demo_portfolio_positions VALUES ('old-position','portfolio','session','12345');
  INSERT INTO demo_portfolio_trades VALUES ('old-trade','portfolio',0,'12345');`);
old.close();
try {
  const { getRawDatabase } = await import('../lib/portfolioDb');
  const db = getRawDatabase();
  const positions = db.pragma('table_info(demo_portfolio_positions)') as Array<{ name: string }>;
  const orders = db.pragma('table_info(demo_portfolio_orders)') as Array<{ name: string }>;
  const trades = db.pragma('table_info(demo_portfolio_trades)') as Array<{ name: string }>;
  assert.ok(positions.some((column) => column.name === 'average_entry_price_units'));
  assert.ok(orders.some((column) => column.name === 'limit_price_units'));
  assert.ok(orders.some((column) => column.name === 'stop_price_units'));
  assert.ok(trades.some((column) => column.name === 'execution_price_units'));
  assert.equal((db.prepare('SELECT execution_price_cents AS price FROM demo_portfolio_trades WHERE id = ?').get('old-trade') as { price: string }).price, '12345');
  console.log('Legacy SQLite portfolio schema upgrades without changing old records');
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
