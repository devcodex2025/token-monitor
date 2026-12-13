import Database from 'better-sqlite3';
import { Client } from 'pg';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const sources = {
  auth: ['auth_users', 'user_watchlist'],
  'demo-portfolios': ['demo_portfolio_sessions', 'demo_portfolios', 'demo_portfolio_positions',
    'demo_portfolio_orders', 'demo_portfolio_trades', 'demo_portfolio_ledger',
    'demo_portfolio_snapshots', 'demo_portfolio_settings', 'demo_portfolio_alerts', 'demo_portfolio_events'],
  stocks: ['stock_issuers', 'stock_tokens', 'stock_market_snapshots', 'stock_watchlists', 'stock_alerts', 'stock_alert_events'],
  observations: ['token_observations'],
};

export async function importSqlite(directory: string) {
  if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL for the empty PostgreSQL destination');
  const target = new Client({ connectionString: process.env.DATABASE_URL });
  const totals: Record<string, number> = {};
  await target.connect();
  try {
    await target.query('BEGIN');
    for (const table of Object.values(sources).flat()) {
      await target.query('LOCK TABLE token_monitor.' + table + ' IN ACCESS EXCLUSIVE MODE NOWAIT');
      if ((await target.query('SELECT 1 FROM token_monitor.' + table + ' LIMIT 1')).rowCount) {
        throw new Error('Import requires empty destination tables');
      }
    }
    for (const [file, tables] of Object.entries(sources)) {
      const location = path.join(directory, file + '.sqlite');
      if (!existsSync(location)) continue;
      const source = new Database(location, { readonly: true, fileMustExist: true });
      try {
        source.exec('BEGIN');
        for (const table of tables) {
          const info = source.pragma('table_info(' + table + ')') as Array<{name:string}>;
          if (!info.length) continue;
          const columns = info.map(({name}) => {
            if (!/^[a-z][a-z0-9_]*$/.test(name)) throw new Error('Unexpected source column name');
            return '"' + name + '"';
          }).join(', ');
          let count = 0;
          const batch: unknown[] = [];
          const write = async () => {
            if (!batch.length) return;
            const result = await target.query(`INSERT INTO token_monitor.${table} (${columns})
              SELECT ${columns} FROM jsonb_populate_recordset(NULL::token_monitor.${table}, $1::jsonb)`,
              [JSON.stringify(batch, (_, value) => typeof value === 'bigint' ? value.toString() : value)]);
            count += result.rowCount ?? 0;
            batch.length = 0;
          };
          for (const row of source.prepare('SELECT * FROM ' + table + ' ORDER BY rowid').safeIntegers().iterate()) {
            batch.push(row);
            if (batch.length === 500) await write();
          }
          await write();
          const expected = (source.prepare('SELECT COUNT(*) AS n FROM ' + table).get() as { n:number }).n;
          const stored = await target.query('SELECT count(*) FROM token_monitor.' + table);
          if (expected !== count || Number(stored.rows[0].count) !== count) throw new Error('Count mismatch in ' + table);
          if (count && ['stock_alerts','stock_watchlists','stock_alert_events'].includes(table)) {
            const { rows } = await target.query('SELECT max(id) + 1 AS next FROM token_monitor.' + table);
            await target.query('ALTER TABLE token_monitor.' + table + ' ALTER COLUMN id RESTART WITH ' + BigInt(rows[0].next));
          }
          totals[table] = count;
        }
      } finally { source.close(); }
    }
    if (!Object.keys(totals).length) throw new Error('No supported SQLite tables found');
    await target.query('COMMIT');
    return totals;
  } catch (error) {
    await target.query('ROLLBACK');
    throw error;
  } finally {
    await target.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  importSqlite(process.argv[2] || process.env.TOKEN_MONITOR_DATA_DIR || 'data')
    .then(totals => console.log('Verified import', totals))
    .catch(error => {
      console.error('Import failed', error.code || (error.message?.startsWith('Import requires') ? error.message : 'Check the source and destination configuration'));
      process.exitCode = 1;
    });
}
