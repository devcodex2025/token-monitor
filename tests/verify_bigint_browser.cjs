// Exercise the production bundler's browser mapping without a global Buffer.
const assert = require('node:assert/strict');
const { mkdtempSync, writeFileSync, readFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { runInNewContext } = require('node:vm');
const { webpack } = require('next/dist/compiled/webpack/webpack');

const directory = mkdtempSync(path.join(tmpdir(), 'token-monitor-bigint-web-'));
const vendor = path.resolve(__dirname, '../vendor/bigint-buffer/index.cjs');
writeFileSync(path.join(directory, 'entry.mjs'), `
import { toBigIntLE, toBigIntBE, toBufferLE, toBufferBE } from ${JSON.stringify(vendor)};
for (const width of [8, 16, 24, 32, 33, 64]) {
  const value = (1n << BigInt(width * 8)) - 1n;
  if (toBigIntLE(toBufferLE(value, width)) !== value) throw Error('LE browser round trip');
  if (toBigIntBE(toBufferBE(value, width)) !== value) throw Error('BE browser round trip');
}
if (toBufferBE(0x1234n, 4).toString('hex') !== '00001234') throw Error('BE vector');
if (toBufferLE(0x1234n, 4).toString('hex') !== '34120000') throw Error('LE vector');
let rejected = false;
try { toBufferLE(256n, 1); } catch (error) { rejected = error instanceof RangeError; }
if (!rejected) throw Error('Browser overflow accepted');
globalThis.compatibilityPassed = true;
`);

const compiler = webpack({
  context: directory, mode: 'production', target: 'web',
  optimization: { minimize: false }, entry: './entry.mjs',
  output: { path: path.join(directory, 'output'), filename: 'entry.js' },
});
compiler.run((error, stats) => {
  compiler.close(() => {
    try {
      assert.ifError(error);
      assert.equal(stats.hasErrors(), false, stats.toString({ all: false, errors: true }));
      const sandbox = {};
      runInNewContext(readFileSync(path.join(directory, 'output/entry.js'), 'utf8'), sandbox, { timeout: 5000 });
      assert.equal(sandbox.Buffer, undefined);
      assert.equal(sandbox.compatibilityPassed, true);
      console.log('Next Webpack browser conversion passed without global Buffer');
    } catch (failure) {
      console.error(failure);
      process.exitCode = 1;
    } finally {
      assert.equal(path.dirname(directory), path.resolve(tmpdir()));
      assert.ok(path.basename(directory).startsWith('token-monitor-bigint-web-'));
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
