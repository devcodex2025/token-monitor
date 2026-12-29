import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const repo = fileURLToPath(new URL('../', import.meta.url));
const cli = path.join(repo, '.agents/skills/token-monitor-portfolio/scripts/validate.ts');
const tsx = path.join(repo, 'node_modules/tsx/dist/cli.mjs');

test('portfolio skill validates its output through the real import contract', async (t) => {
  const directory = mkdtempSync(path.join(tmpdir(), 'tm-skill-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const input = path.join(directory, 'portfolio.json');
  const sol = 'So11111111111111111111111111111111111111112';
  const jup = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN';
  function run(value: unknown, type = 'crypto', extra: string[] = []) {
    writeFileSync(input, JSON.stringify(value));
    return spawnSync(process.execPath, [tsx, cli, '--repo', repo, '--type', type, '--file', input, ...extra], {
      encoding: 'utf8', cwd: directory, timeout: 20000,
    });
  }
  await t.test('both existing examples remain accepted without reformatting the import schema', () => {
    for (const type of ['crypto', 'stocks']) {
      const value = JSON.parse(readFileSync(path.join(repo, `public/examples/demo-${type}-example.json`), 'utf8'));
      const result = run(value, type);
      assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(JSON.parse(result.stdout), value);
      assert.match(result.stderr, /not.*availability/i);
    }
  });
  await t.test('fixed-point eight-place weights normalize to exactly 100', () => {
    const result = run([{ mint: sol, weight: '60.12345678' }, { mint: jup, weight: '39.87654322' }]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(JSON.parse(result.stdout)[0].weight, '60.12345678');
  });
  await t.test('rejects malformed allocations and address-shaped non-public-keys', () => {
    for (const value of [[], [{ mint: sol, weight: '99.99999999' }], [{ mint: sol, weight: '100.00000001' }],
      [{ mint: sol, weight: '100', price: 1 }], [{ mint: sol, weight: '-1' }],
      [{ mint: sol, weight: '0' }], [{ mint: sol, weight: '1e2' }],
      [{ mint: sol, weight: '60' }, { mint: sol, weight: '40' }],
      [{ mint: 'z'.repeat(32), weight: '100' }], [{ symbol: 'NVDA', weight: '100' }]]) {
      const result = run(value);
      assert.equal(result.status, 1, JSON.stringify(value));
      assert.equal(result.stdout, '');
    }
  });
  await t.test('enforces file bytes and rows and never emits partial successful output', () => {
    const oversized = run([{ mint: sol, weight: '100', padding: '😀'.repeat(5000) }]);
    assert.equal(oversized.status, 1);
    assert.match(oversized.stderr, /16384|16.*KiB/i);
    const rows = run(Array.from({ length: 51 }, () => ({ mint: sol, weight: '1' })));
    assert.equal(rows.status, 1);
    writeFileSync(input, '{');
    const invalid = spawnSync(process.execPath, [tsx, cli, '--repo', repo, '--type', 'crypto', '--file', input], { encoding: 'utf8' });
    assert.equal(invalid.status, 1);
    assert.equal(invalid.stdout, '');
  });
  await t.test('rejects unknown class/flags and leaves source files untouched', () => {
    assert.equal(run([{ mint: sol, weight: '100' }], 'other').status, 1);
    assert.equal(run([{ mint: sol, weight: '100' }], 'crypto', ['--execute']).status, 1);
    const text = readFileSync(input, 'utf8');
    assert.deepEqual(JSON.parse(text), [{ mint: sol, weight: '100' }]);
  });
});
