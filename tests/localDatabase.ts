import { closeDatabase } from '../lib/postgres';
import { Client } from 'pg';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

// Never run fixture writes against the application's database.
export async function localDatabase() {
  const url = new URL(process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/postgres');
  const host = url.searchParams.get('host') || url.hostname;
  if (!host.startsWith('/') && !['localhost', '127.0.0.1', '[::1]'].includes(host)) {
    throw new Error('Tests require local PostgreSQL');
  }
  const name = 'tm_test_' + randomUUID().replaceAll('-', '');
  const admin = new Client({connectionString: url.href});
  await admin.connect();
  await admin.query('CREATE DATABASE ' + name);
  url.pathname = '/' + name;
  process.env.DATABASE_URL = url.href;
  const connection = new Client({connectionString: url.href});
  async function cleanup() {
    await closeDatabase();
    await connection.end();
    await admin.query('DROP DATABASE ' + name + ' WITH (FORCE)');
    await admin.end();
  }
  try {
    await connection.connect();
    const directory = fileURLToPath(new URL('../supabase/migrations/', import.meta.url));
    for (const file of readdirSync(directory).filter(name => name.endsWith('.sql')).sort()) {
      await connection.query('BEGIN');
      await connection.query(readFileSync(path.join(directory, file), 'utf8'));
      await connection.query('COMMIT');
    }
    return cleanup;
  } catch (error) {
    await cleanup();
    throw error;
  }
}
