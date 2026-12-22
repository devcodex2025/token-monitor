import { localDatabase } from './localDatabase';
const cleanup = await localDatabase();
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'token-monitor-observations-'));
const originalDirectory = process.cwd();
process.chdir(dir);
const { recordTokenObservations, getTokenObservationCoverage, summarizeTokenObservations } = await import('../lib/observationDb');
const { parseOfficialSolanaRegistry, parseIssuerProductsPage } = await import('../lib/tokenizedStocks');
const mint = 'So11111111111111111111111111111111111111112';
const issuerData = { props: { pageProps: { products: { products: [{ symbol: 'SOLx', slug: 'sol', addresses: { solana: mint } }, { symbol: 'FAKEx', addresses: { solana: 'invalid' } }], page: { totalItems: 2 } } } } };
try {
  const registry = parseOfficialSolanaRegistry(`<script type="application/json" id="__NEXT_DATA__">${JSON.stringify(issuerData)}</script>`);
  assert.deepEqual(registry.mints.get(mint), { symbol: 'SOLX', slug: 'sol' });
  assert.equal(registry.mints.size, 1);
  const issuerPage = parseIssuerProductsPage({ products: [{ symbol: 'SOLx', deployments: [{ network: 'Solana', address: `svm:${mint}` }, { network: 'Ethereum', address: '0x123' }] }] });
  assert.equal(issuerPage.get(mint)?.symbol, 'SOLX');
  assert.equal(issuerPage.size, 1);
  assert.throws(() => parseOfficialSolanaRegistry('<html>no registry</html>'));
  const token = { id: mint, type: 'token' as const, attributes: { address: mint, price_usd: '3.2', total_reserve_in_usd: null } };
  await recordTokenObservations([token], 'coingecko-pro', 1000);
  await recordTokenObservations([token], 'coingecko-pro', 1000);
  await recordTokenObservations([token], 'coingecko-pro', 2000);
  assert.equal((await getTokenObservationCoverage(mint, 1000, 3000, 1000)).complete, true);
  assert.equal((await getTokenObservationCoverage(mint, 1000, 3000, 999)).complete, false);
  assert.equal((await summarizeTokenObservations(mint, 1000, 3000, 999)).summary, null);
  assert.equal((await summarizeTokenObservations(mint, 1000, 3000, 1000)).summary?.priceChangePct, 0);
  assert.equal((await getTokenObservationCoverage(mint, 1000, 3000, 1000)).samples, 2, 'same observation must be stored once');
  assert.equal((await getTokenObservationCoverage('other', 1000, 3000, 1000)).complete, false);
  await recordTokenObservations([{ ...token, id: 'no-price', attributes: { address: 'no-price', price_usd: null, total_reserve_in_usd: '5' } }], 'coingecko-pro', 1000);
  assert.equal((await getTokenObservationCoverage('no-price', 1000, 3000, 1000)).samples, 0, 'reserve is not price history');
  console.log('Issuer mint mapping and historical observation coverage checks passed');
} finally {
  process.chdir(originalDirectory);
  await cleanup();
  fs.rmSync(dir, { recursive: true, force: true });
}
