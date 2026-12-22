import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PublicKey } from '@solana/web3.js';
import {
  allocatedUsd, calculateImportAllocation, FULL_WEIGHT, MAX_IMPORT_BYTES, MAX_IMPORT_ROWS,
  parseImportBudget, parsePortfolioImport, parseWeightedImport, sumImportWeight,
} from '../lib/portfolioImportFormat';
import { parseUsdPriceUnits } from '../lib/portfolioAccounting';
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
assert.equal(MAX_IMPORT_ROWS, 50);
const stockRows = Array.from({ length: 51 }, (_, index) => ({ symbol: `STOCK${index}`, quantity: '1' }));
const tokenRows = Array.from({ length: 51 }, (_, index) => {
  const bytes = new Uint8Array(32);
  bytes[31] = index + 1;
  return { mint: new PublicKey(bytes).toBase58(), quantity: '1' };
});
for (const [type, rows] of [['stocks', stockRows], ['crypto', tokenRows]] as const) {
  assert.equal(parsePortfolioImport(rows.slice(0, 50), type).length, 50);
  assert.throws(() => parsePortfolioImport(rows, type), /1–50 assets/);
  const example = JSON.parse(readFileSync(new URL(`../public/examples/demo-${type}-example.json`, import.meta.url), 'utf8'));
  assert.equal(sumImportWeight(parseWeightedImport(example)), FULL_WEIGHT);
}
assert.throws(() => parsePortfolioImport(['NVDA', 'nvda'], 'stocks'), /Row 2: duplicate asset/);
assert.throws(() => parsePortfolioImport(['SOL'], 'crypto'), /Solana token mint/);
assert.throws(() => parsePortfolioImport([{ mint: sol, symbol: 'NVDA' }], 'stocks'), /one stock ticker/);
for (const quantity of ['', '0', '-1', '0.000000001', '1e3']) {
  assert.throws(() => parsePortfolioImport([{ mint: sol, quantity }], 'crypto'), /positive quantity/);
}
assert.throws(() => parsePortfolioImport([{ symbol: 'NVDA', role: 'premium' }], 'stocks'), /optional quantity/);

const partial = parseWeightedImport([{ mint: tokenRows[0].mint, weight: '60.12500000' }]);
const complement = parseWeightedImport([{ mint: tokenRows[1].mint, weight: '39.875' }]);
assert.equal(sumImportWeight(partial), 6_012_500_000n);
assert.equal(sumImportWeight([...partial, ...complement]), FULL_WEIGHT);
assert.throws(() => parseWeightedImport([{ symbol: '000660.KS', weight: '100' }]), /Solana token address/);
assert.throws(() => parseWeightedImport([{ mint: sol, symbol: 'NVDA', weight: '100' }]), /Solana token address/);
assert.throws(() => parseWeightedImport([{ mint: '000660.KS', weight: '100' }]), /mint must be a Solana token address/);
assert.throws(() => parseWeightedImport([...partial, { mint: tokenRows[0].mint, weight: '39.875' }]), /duplicate asset/);
for (const weight of ['', '0', '-1', 'NaN', '1e2', '100.00000001', '0.000000001', null]) {
  assert.throws(() => parseWeightedImport([{ mint: sol, weight }]), /positive weight/);
}
assert.throws(() => parseWeightedImport([{ mint: sol, quantity: '5' }]), /and weight/);
const weightedRows = tokenRows.map(({ mint }) => ({ mint, weight: '2' }));
assert.equal(sumImportWeight(parseWeightedImport(weightedRows.slice(0, 50))), FULL_WEIGHT);
assert.throws(() => parseWeightedImport(weightedRows), /1–50 assets/);
assert.equal(parseImportBudget('1000.25'), 100025n);
for (const invalid of ['0', '-1', '1.001', '1e3', '1000000.01', {}, null]) assert.equal(parseImportBudget(invalid), null);

assert.equal(allocatedUsd(100000n, sumImportWeight(partial)), '601.25');
assert.equal(allocatedUsd(100000n, FULL_WEIGHT - sumImportWeight(partial)), '398.75');
assert.deepEqual(calculateImportAllocation(100000n, '60.125', parseUsdPriceUnits('7')!), {
  quantity: 8_589_285_714n, debitCents: 60_125n, roundGrossDown: false,
});
assert.deepEqual(calculateImportAllocation(101n, '50', parseUsdPriceUnits('0.001')!), {
  quantity: 50_500_000_000n, debitCents: 50n, roundGrossDown: true,
});
assert.equal(calculateImportAllocation(100000n, '10', 0n), null);
assert.equal(calculateImportAllocation(1n, '50', parseUsdPriceUnits('0.001')!), null);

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
console.log('Verified allocation totals, fixed-point calculations, both asset types, legacy quantities and bounded request parsing.');
