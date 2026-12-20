import assert from 'node:assert/strict';
import { MAX_IMPORT_BYTES, MAX_IMPORT_ROWS, parsePortfolioImport } from '../lib/portfolioImportFormat';
import { readRequestJson, RequestJsonError } from '../lib/requestJson';

const sol = 'So11111111111111111111111111111111111111112';
assert.deepEqual(parsePortfolioImport(['nvda', { symbol: 'aapl', quantity: '1.5000' }], 'stocks'), [
  { symbol: 'NVDA', quantity: '1' },
  { symbol: 'AAPL', quantity: '1.5' },
]);
assert.deepEqual(parsePortfolioImport([{ mint: sol, quantity: '0.00000001' }], 'crypto'), [
  { mint: sol, quantity: '0.00000001' },
]);
assert.throws(() => parsePortfolioImport([], 'stocks'), /JSON array/);
assert.throws(() => parsePortfolioImport(Array(MAX_IMPORT_ROWS + 1).fill('NVDA'), 'stocks'), /JSON array/);
assert.throws(() => parsePortfolioImport(['NVDA', 'nvda'], 'stocks'), /Row 2: duplicate asset/);
assert.throws(() => parsePortfolioImport(['SOL'], 'crypto'), /Solana token mint/);
assert.throws(() => parsePortfolioImport([{ mint: sol, symbol: 'NVDA' }], 'stocks'), /one stock ticker/);
for (const quantity of ['', '0', '-1', '0.000000001', '1e3']) {
  assert.throws(() => parsePortfolioImport([{ mint: sol, quantity }], 'crypto'), /positive quantity/);
}
assert.throws(() => parsePortfolioImport([{ symbol: 'NVDA', role: 'premium' }], 'stocks'), /optional quantity/);

function request(body: string, headers: Record<string, string> = {}) {
  return new Request('http://localhost/api/demo-portfolios/test/import', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body,
  });
}
const status = (expected: number) => (error: unknown) => error instanceof RequestJsonError && error.status === expected;
assert.deepEqual(await readRequestJson(request('["NVDA"]'), MAX_IMPORT_BYTES), ['NVDA']);
await assert.rejects(readRequestJson(request('['), MAX_IMPORT_BYTES), status(400));
await assert.rejects(readRequestJson(request('[]', { 'Sec-Fetch-Site': 'cross-site' }), MAX_IMPORT_BYTES), status(403));
await assert.rejects(readRequestJson(request('[]', { 'Content-Type': 'text/plain' }), MAX_IMPORT_BYTES), status(415));
await assert.rejects(readRequestJson(request('[]', { 'Content-Length': String(MAX_IMPORT_BYTES + 1) }), MAX_IMPORT_BYTES), status(413));
await assert.rejects(readRequestJson(request(JSON.stringify('é'.repeat(MAX_IMPORT_BYTES))), MAX_IMPORT_BYTES), status(413));
console.log('Verified both JSON formats, row validation and bounded request parsing.');
