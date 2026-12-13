import { Client } from 'pg';
import { pathToFileURL } from 'node:url';

// Ordered by foreign-key dependencies. Never transfer session and nonce records.
const tables = [
  'auth_users','user_watchlist','demo_portfolio_sessions','demo_portfolios',
  'demo_portfolio_positions','demo_portfolio_orders','demo_portfolio_trades',
  'demo_portfolio_ledger','demo_portfolio_snapshots','demo_portfolio_settings',
  'demo_portfolio_alerts','demo_portfolio_events','stock_issuers','stock_tokens',
  'stock_market_snapshots','stock_watchlists','stock_alerts','stock_alert_events','token_observations',
];

export async function transferPostgres(from: string, to: string, commit: boolean) {
  if (!from || !to || from === to) throw new Error('Two distinct connections required');
  const source = new Client({connectionString:from});
  const target = new Client({connectionString:to});
  const counts: Record<string, number> = {};
  try {
    await Promise.all([source.connect(),target.connect()]);
    await source.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await target.query('BEGIN');
    for (const table of tables) {
      const relation = 'token_monitor.' + table;
      await target.query('LOCK TABLE ' + relation + ' IN ACCESS EXCLUSIVE MODE NOWAIT');
      if ((await target.query('SELECT 1 FROM ' + relation + ' LIMIT 1')).rowCount) {
        throw new Error('Destination not empty');
      }
      await source.query('DECLARE transfer_rows NO SCROLL CURSOR FOR SELECT * FROM ' + relation);
      let copied = 0;
      for (;;) {
        const {rows} = await source.query('FETCH 500 FROM transfer_rows');
        if (!rows.length) break;
        const insert = await target.query('INSERT INTO ' + relation +
          ' SELECT * FROM jsonb_populate_recordset(NULL::' + relation + ', $1::jsonb)', [JSON.stringify(rows)]);
        copied += insert.rowCount ?? 0;
      }
      await source.query('CLOSE transfer_rows');
      const count = 'SELECT count(*) AS n FROM ' + relation;
      for (const connection of [source,target]) {
        if (Number((await connection.query(count)).rows[0].n) !== copied) throw new Error('Count mismatch');
      }
      counts[table] = copied;
      const identity = table === 'demo_portfolio_trades' ? 'trade_sequence' :
        ['stock_watchlists','stock_alerts','stock_alert_events'].includes(table) ? 'id' : null;
      if (copied && identity) {
        const { rows } = await target.query('SELECT max(' + identity + ') + 1 AS next FROM ' + relation);
        await target.query('ALTER TABLE ' + relation + ' ALTER COLUMN ' + identity + ' RESTART WITH ' + BigInt(rows[0].next));
      }
    }
    await source.query('COMMIT');
    await target.query(commit ? 'COMMIT' : 'ROLLBACK');
    return counts;
  } finally {
    // Closing an uncommitted connection rolls back the entire import.
    await Promise.allSettled([source.end(),target.end()]);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const commit = process.argv.includes('--commit');
  transferPostgres(process.env.DATABASE_URL || '',process.env.TARGET_DATABASE_URL || '',commit)
    .then(counts => console.log(commit ? 'Transfer committed' : 'Dry run rolled back',counts))
    .catch(cause => { console.error('Transfer failed',cause.code || 'Check connection settings and empty destination');process.exitCode=1; });
}
