import { AsyncLocalStorage } from 'node:async_hooks';
import { Pool, type PoolClient, types } from 'pg';

const state = globalThis as typeof globalThis & { tokenMonitorPool?: Pool };
const transactions = new AsyncLocalStorage<PoolClient>();

export function connectionOptions(connectionString: string, ca?: string) {
  if (!ca) return { connectionString };
  const url = new URL(connectionString);
  for (const key of ['ssl', 'sslmode', 'sslcert', 'sslkey', 'sslrootcert']) {
    url.searchParams.delete(key);
  }
  return { connectionString: url.href, ssl: { ca, rejectUnauthorized: true } };
}

function pool() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is required for Token Monitor storage');
  if (!state.tokenMonitorPool) {
    const ca = process.env.DATABASE_CA_CERT?.trim();
    state.tokenMonitorPool = new Pool({
      // pg replaces explicit SSL options if the URI contains SSL parameters.
      // A custom CA must always verify both the chain and the hostname.
      ...connectionOptions(connectionString, ca),
      max: 3, idleTimeoutMillis: 10000, connectionTimeoutMillis: 10000,
      allowExitOnIdle: true,
      // Millisecond timestamps and identity IDs use int8. Monetary and token units
      // are stored as decimal strings and converted to bigint by the ledger.
      types: { getTypeParser(oid, format) {
        if (oid === 20 && format !== 'binary') return (raw: string) => {
          const number = Number(raw);
          if (!Number.isSafeInteger(number)) throw new Error('Database integer outside safe range');
          return number;
        };
        return types.getTypeParser(oid, format);
      } },
    });
    state.tokenMonitorPool.on('error', () => console.error('Database connection lost'));
  }
  return state.tokenMonitorPool;
}

async function transaction<T>(work: () => Promise<T>): Promise<T> {
  if (transactions.getStore()) return work();
  for (let attempt = 0; ; attempt++) {
    const client = await pool().connect();
    try {
      await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
      const result = await transactions.run(client, work);
      await client.query('COMMIT');
      return result;
    } catch (cause) {
      await client.query('ROLLBACK').catch(() => {});
      const code = (cause as {code?: string}).code;
      if (attempt >= 3 || (code !== '40001' && code !== '40P01')) throw cause;
    } finally {
      client.release();
    }
  }
}

// Application SQL uses either positional ? or named @field parameters.
// Only placeholder numbers are interpolated. All values go to pg separately.
function prepare(sql: string) {
  const names: string[] = [];
  let position = 0;
  const text = sql.replace(/\?|@(\w+)/g, (_, name?: string) => {
    if (name) names.push(name);
    return '$' + (++position);
  });
  async function query(args: unknown[]) {
    const values = names.length ? names.map(name => (args[0] as Record<string, unknown>)[name]) : args;
    return (transactions.getStore() ?? pool()).query(text, values);
  }
  return {
    async run(...args: unknown[]) {
      const result = await query(args);
      return { changes: result.rowCount ?? 0 };
    },
    async get(...args: unknown[]): Promise<unknown> { return (await query(args)).rows[0]; },
    async all(...args: unknown[]): Promise<unknown[]> { return (await query(args)).rows; },
  };
}
export const postgres = { prepare, transaction };

export async function closeDatabase() {
  const existing = state.tokenMonitorPool;
  delete state.tokenMonitorPool;
  await existing?.end();
}
