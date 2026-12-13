import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { localDatabase } from './localDatabase';
import { importSqlite } from '../scripts/import-sqlite';
import { postgres } from '../lib/postgres';

const cleanup = await localDatabase();
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'token-monitor-migration-'));
try {
  const old = new Database(path.join(dir, 'demo-portfolios.sqlite'));
  old.exec(`CREATE TABLE demo_portfolios (id TEXT, user_id TEXT, portfolio_type TEXT, session_id TEXT,
    initial_capital_cents TEXT, cash_balance_cents TEXT, created_at INTEGER, updated_at INTEGER);
    INSERT INTO demo_portfolios VALUES ('p','alice','crypto','s','50000','12345',10,11);
    CREATE TABLE demo_portfolio_positions (id TEXT, portfolio_id TEXT,session_id TEXT,asset_mint TEXT,
      asset_name TEXT,asset_symbol TEXT,quantity_units TEXT,average_entry_price_cents TEXT,updated_at INTEGER);
    INSERT INTO demo_portfolio_positions VALUES ('old-position','p','s','mint','Token','T','9007199254740993','12345',11);`);
  old.close();
  const counts = await importSqlite(dir);
  assert.equal(counts.demo_portfolio_positions,1);
  assert.deepEqual(await postgres.prepare(`SELECT average_entry_price_cents,average_entry_price_units,quantity_units
    FROM token_monitor.demo_portfolio_positions`).get(),{
      average_entry_price_cents:'12345',average_entry_price_units:null,quantity_units:'9007199254740993',
    });
  await assert.rejects(importSqlite(dir), /empty destination/);
  assert.equal((await postgres.prepare('SELECT * FROM token_monitor.demo_portfolios').all()).length,1);
  console.log('SQLite to PostgreSQL import preserves legacy cent amounts and large quantities and rejects a populated target');
} finally {
  await cleanup();
  fs.rmSync(dir,{recursive:true,force:true});
}
