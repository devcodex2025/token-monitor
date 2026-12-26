import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

// Next bundles the local compatibility module into its server chunks. Verify
// those exact tested chunks are copied into the deployable standalone artifact.
const server = '.next/server';
const standalone = '.next/standalone/.next/server';
const files = readdirSync(standalone, { recursive: true }).filter(file => file.endsWith('.js'));
let matches = 0;
for (const file of files) {
  const packaged = readFileSync(path.join(standalone, file));
  const text = packaged.toString();
  if (!text.includes('Expected an unsigned bigint') || !text.includes('Value does not fit the byte width')) continue;
  assert.deepEqual(packaged, readFileSync(path.join(server, file)));
  matches++;
}
assert.ok(matches > 0, 'Standalone must contain the tested pure-JS conversion implementation');
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
assert.equal(lock.packages['node_modules/bigint-buffer'].link, true);
assert.equal(lock.packages['vendor/bigint-buffer'].name, '@token-monitor/bigint-buffer');
assert.equal(Object.values(lock.packages).some(entry => /registry[^\s]*\/bigint-buffer\/-\//.test(entry.resolved ?? '')), false);
console.log(`Standalone contains ${matches} byte-identical tested conversion chunks and no upstream bigint-buffer package`);
