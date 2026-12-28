import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

const valid = {
  VERCEL_ENV: 'preview', TOKEN_MONITOR_PREVIEW_ISOLATED: '1',
  DATABASE_URL: 'postgresql://postgres.pyqvwryeucvjcbfmczyd:fixture@aws-0-eu-central-1.pooler.supabase.com:6543/postgres',
  DEMO_ORDER_WORKER_ENABLED: '0',
};
function loadConfig(overrides) {
  const env = { ...process.env };
  for (const name of ['VERCEL_ENV', 'TOKEN_MONITOR_PREVIEW_ISOLATED', 'DATABASE_URL', 'TMR_RECIPIENT', 'DEMO_ORDER_WORKER_ENABLED']) delete env[name];
  return spawnSync(process.execPath, ['--input-type=module', '-e', "await import('./next.config.mjs')"], {
    cwd: new URL('..', import.meta.url), env: { ...env, ...overrides }, encoding: 'utf8', timeout: 10000,
  });
}
test('isolated preview accepts only the approved direct database or pooler identity', () => {
  assert.equal(loadConfig(valid).status, 0);
  assert.equal(loadConfig({ ...valid, DATABASE_URL: 'postgresql://fixture:fixture@db.pyqvwryeucvjcbfmczyd.supabase.co:5432/postgres' }).status, 0);
});
for (const [label, change] of [
  ['missing isolation flag', { TOKEN_MONITOR_PREVIEW_ISOLATED: '' }],
  ['missing database', { DATABASE_URL: '' }],
  ['production database', { DATABASE_URL: 'postgresql://postgres:fixture@db.oyyvypspbvhqdhsjglbq.supabase.co:5432/postgres' }],
  ['wrong pooler identity', { DATABASE_URL: 'postgresql://postgres.oyyvypspbvhqdhsjglbq:fixture@aws-0-eu-central-1.pooler.supabase.com:6543/postgres' }],
  ['deceptive hostname', { DATABASE_URL: 'postgresql://postgres.pyqvwryeucvjcbfmczyd:fixture@db.pyqvwryeucvjcbfmczyd.supabase.co.attacker.invalid/postgres' }],
  ['query host override', { DATABASE_URL: valid.DATABASE_URL + '?host=db.oyyvypspbvhqdhsjglbq.supabase.co' }],
  ['query user override', { DATABASE_URL: valid.DATABASE_URL + '?user=postgres.oyyvypspbvhqdhsjglbq' }],
  ['malformed encoded identity', { DATABASE_URL: valid.DATABASE_URL.replace('postgres.pyq', '%XX.pyq') }],
  ['enabled checkout', { TMR_RECIPIENT: 'fixture-recipient' }],
  ['worker default', { DEMO_ORDER_WORKER_ENABLED: '' }],
]) test(`preview rejects ${label} without exposing connection credentials`, () => {
  const result = loadConfig({ ...valid, ...change });
  assert.notEqual(result.status, 0, label);
  assert.match(result.stderr, /Isolated preview configuration required/);
  assert.ok(!result.stderr.includes('postgresql://'), 'no connection string in failure');
});
test('local and production config remain available without preview-only settings', () => {
  assert.equal(loadConfig({}).status, 0);
  assert.equal(loadConfig({ VERCEL_ENV: 'production' }).status, 0);
});
