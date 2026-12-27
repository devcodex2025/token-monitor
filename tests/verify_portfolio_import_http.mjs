import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { PublicKey } from '@solana/web3.js';
import bs58 from 'bs58';
import nacl from 'tweetnacl';
import { postgres } from '../lib/postgres';
import { localDatabase } from './localDatabase';
import nextConfig from '../next.config.mjs';

const cleanup = await localDatabase();
const server = createServer();
let app;
try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;
  process.env.NEXTAUTH_URL = origin;
  process.env.NEXTAUTH_SECRET = randomUUID();
  process.env.COINGECKO_PRO_API_KEY = 'portfolio-import-test';
  // Keep unrelated background workers off for this isolated HTTP test.
  globalThis.__marketWarmupWorkerStarted = true;
  globalThis.__priceAlertWorkerStarted = true;
  globalThis.__demoPortfolioOrderWorkerStarted = true;

  const mint = (id) => new PublicKey(Uint8Array.from({ length: 32 }, (_, index) => index === 31 ? id : 0)).toBase58();
  const assets = ['NVDA', 'AAPL', 'NOQUOTE', 'STALE', 'EXPIRING'].map((symbol, index) => ({
    mintAddress: mint(index + 1), tokenTicker: `${symbol}x`, underlyingTicker: symbol, companyName: symbol,
  }));
  globalThis.__tokenStockDiscovery = { assets, checkedAt: Date.now(), sourceStatus: 'fixture', coverageLimitations: [] };
  let nvdaPrice = 7;
  const prices = (address) => address === mint(1) ? nvdaPrice : address === mint(2) ? 200 : address === mint(3) ? null : 10;
  // Supply upstream responses at the existing CoinGecko request boundary.
  globalThis.__cgInFlight = new class extends Map {
    get(key) {
      const match = /^cg:coingecko-pro:(simple_price|tokens_multi|onchain_price):(.+)$/.exec(key);
      if (!match) return super.get(key);
      const addresses = decodeURIComponent(match[2]).split(',');
      const priced = addresses.filter(address => prices(address) !== null);
      // The HTTP response is fetched now even when the provider reports an old observation.
      const timestamp = address => Math.floor(Date.now() / 1000) - (address === mint(4) ? 61 : address === mint(5) ? 56 : 0);
      const data = match[1] === 'onchain_price'
        ? { data: { attributes: {
          token_prices: Object.fromEntries(priced.map(address => [address, String(prices(address))])),
          last_trade_timestamp: Object.fromEntries(priced.map(address => [address, String(timestamp(address))])),
        } } }
        : match[1] === 'simple_price'
        ? Object.fromEntries(priced.map(address => [address, { usd: prices(address), last_updated_at: timestamp(address) }]))
        : { data: priced.map(address => ({
          id: address, type: 'token', attributes: {
            address, name: assets.find(asset => asset.mintAddress === address)?.companyName ?? 'Token',
            symbol: assets.find(asset => asset.mintAddress === address)?.tokenTicker ?? 'TKN',
            price_usd: String(prices(address)),
          },
        })), included: [] };
      return Promise.resolve({ data, cached: false, fetchedAt: Date.now(), expiresAt: Date.now() + 60_000 });
    }
  }();

  const { default: next } = await import('next');
  app = next({
    dev: false, hostname: '127.0.0.1', port,
    // The Website and this test share build files. Never persist fixture results in its cache.
    conf: { ...nextConfig, experimental: { ...nextConfig.experimental, isrFlushToDisk: false } },
  });
  await app.prepare();
  server.on('request', app.getRequestHandler());

  class Client {
    cookies = new Map();
    async request(path, options = {}) {
      const headers = new Headers(options.headers);
      headers.set('cookie', Array.from(this.cookies, ([name, value]) => `${name}=${value}`).join('; '));
      const response = await fetch(origin + path, { ...options, headers, redirect: 'manual' });
      for (const cookie of response.headers.getSetCookie()) {
        const [pair] = cookie.split(';');
        const split = pair.indexOf('=');
        this.cookies.set(pair.slice(0, split), pair.slice(split + 1));
      }
      return response;
    }
    async json(path, body) {
      const response = await this.request(path, body === undefined ? {} : {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      return { status: response.status, data: await response.json() };
    }
    async signIn(premium = false) {
      const key = nacl.sign.keyPair();
      const address = bs58.encode(key.publicKey);
      const { data: { message, nonce } } = await this.json('/api/auth/wallet-challenge', { address });
      const { data: { csrfToken } } = await this.json('/api/auth/csrf');
      const signature = bs58.encode(nacl.sign.detached(new TextEncoder().encode(message), key.secretKey));
      await this.request('/api/auth/callback/wallet', {
        method: 'POST', body: new URLSearchParams({ address, nonce, csrfToken, signature, json: 'true' }),
      });
      const { data: session } = await this.json('/api/auth/session');
      assert.ok(session.user?.id);
      if (premium) await postgres.prepare('INSERT INTO token_monitor.premium_grants VALUES (?, ?, ?)').run(session.user.id, Date.now(), 'test');
    }
    async create(type) {
      const { status, data } = await this.json('/api/demo-portfolios', { portfolioType: type, startingCapitalUsd: '1000' });
      assert.equal(status, 201);
      return data.portfolio;
    }
  }

  const alice = new Client();
  const guest = new Client();
  const bob = new Client();
  await alice.signIn(true);
  await bob.signIn();
  const stock = await alice.create('stocks');
  const bobStock = await bob.create('stocks');
  const endpoint = `/api/demo-portfolios/${stock.id}/import`;
  const preview = (items, budgetUsd = '1000') => ({ action: 'preview', items, budgetUsd, sessionId: stock.sessionId });
  const confirm = previewToken => ({ action: 'confirm', previewToken, sessionId: stock.sessionId });
  const rows = [{ mint: mint(1), weight: '60.125' }, { mint: mint(2), weight: '39.875' }];
  assert.equal((await guest.json(endpoint, preview(rows))).status, 401);
  assert.equal((await bob.json(endpoint, preview(rows))).status, 404);
  assert.equal((await bob.json(`/api/demo-portfolios/${bobStock.id}/import`, { ...preview(rows), sessionId: bobStock.sessionId })).status, 403);
  assert.equal((await alice.json(endpoint, preview(rows.slice(0, 1)))).status, 400);
  assert.equal((await alice.json(endpoint, preview([{ ...rows[0], weight: '60.12500001' }, rows[1]]))).status, 400);
  assert.equal((await alice.json(endpoint, preview(rows, '1000.01'))).status, 409);
  assert.equal((await alice.json(endpoint, preview([...rows.slice(0, 1), { mint: mint(1), weight: '39.875' }]))).status, 400);
  const ticker = await alice.json(endpoint, preview([{ symbol: 'NVDA', weight: '100' }]));
  assert.equal(ticker.status, 400);
  assert.match(ticker.data.error, /Solana token address/);
  const unavailable = await alice.json(endpoint, preview([{ mint: mint(8), weight: '100' }]));
  assert.equal(unavailable.status, 400);
  assert.match(unavailable.data.error, /is unavailable in the verified tokenized stock catalogue/);
  const unavailableBatch = await alice.json(endpoint, preview([
    { mint: mint(8), weight: '50' }, { mint: mint(9), weight: '50' },
  ]));
  assert.equal(unavailableBatch.status, 400);
  assert.deepEqual(unavailableBatch.data.error.split('\n').slice(1), [
    `Row 1: ${mint(8)}`, `Row 2: ${mint(9)}`,
  ]);
  for (const address of [mint(3), mint(4)]) {
    const response = await alice.json(endpoint, preview([{ mint: address, weight: '100' }]));
    assert.equal(response.status, 409);
    assert.match(response.data.error, /fresh USD market price/);
  }
  const trades = async (client, portfolio) => (await client.json(`/api/demo-portfolios/${portfolio.id}/trades`)).data.trades;
  const staged = await alice.json(endpoint, preview(rows));
  assert.equal(staged.status, 200, JSON.stringify(staged.data));
  assert.deepEqual(staged.data.rows.map(({ symbol, allocatedUsd, priceUsd, quantity }) => [symbol, allocatedUsd, priceUsd, quantity]), [
    ['NVDA', '601.25', '7', '85.89285714'],
    ['AAPL', '398.75', '200', '1.99375'],
  ]);
  assert.equal(staged.data.remainingUsd, '0.00');
  assert.equal((await trades(alice, stock)).length, 0);
  assert.equal((await alice.json(endpoint, confirm('invalid'))).status, 409);

  const shortPreview = await alice.json(endpoint, preview([{ mint: mint(5), weight: '100' }]));
  assert.equal(shortPreview.status, 200);
  await sleep(Math.max(1, shortPreview.data.expiresAt - Date.now() + 20));
  assert.equal((await alice.json(endpoint, confirm(shortPreview.data.previewToken))).status, 409);
  assert.equal((await trades(alice, stock)).length, 0);

  nvdaPrice = 8; // The approved fresh price must still be the execution price.
  const results = await Promise.all(Array.from({ length: 2 }, () => alice.json(endpoint, confirm(staged.data.previewToken))));
  assert.ok(results.every(response => response.status === 200), JSON.stringify(results));
  assert.equal(results.filter(({ data }) => data.repeated).length, 1);
  assert.equal((await alice.json(endpoint, preview([...rows].reverse()))).data.repeated, true);
  const fills = await trades(alice, stock);
  assert.equal(fills.length, 2);
  assert.equal(fills.find(trade => trade.assetMint === mint(1)).executionPriceUsd, '7');
  assert.equal(fills.reduce((sum, trade) => sum + BigInt(trade.netValueCents), 0n), 100_000n);
  assert.ok(fills.every(trade => trade.tradingFeeCents === '0' && trade.slippageCents === '0'));

  const partialUser = new Client();
  await partialUser.signIn(true);
  const partialStock = await partialUser.create('stocks');
  const partialPath = `/api/demo-portfolios/${partialStock.id}/import`;
  const partialBody = {
    action: 'preview', allowPartial: true, budgetUsd: '1000', sessionId: partialStock.sessionId,
    items: [
      { mint: mint(1), weight: '60' },
      { mint: mint(8), weight: '20' },
      { mint: mint(4), weight: '10' },
      { mint: 'invalid mint', weight: '5' },
    ],
  };
  const partialDraft = await partialUser.json(partialPath, partialBody);
  assert.equal(partialDraft.status, 200);
  assert.equal(partialDraft.data.totalWeight, '95');
  assert.equal(partialDraft.data.importableWeight, '60');
  assert.equal(partialDraft.data.remainingUsd, '400.00');
  assert.deepEqual(partialDraft.data.rows.map(row => row.mint), [mint(1)]);
  assert.deepEqual(partialDraft.data.excluded.map(row => row.row), [2, 3, 4]);
  assert.match(partialDraft.data.excluded[0].message, /catalogue/);
  assert.match(partialDraft.data.excluded[1].message, /fresh USD market price/);
  assert.match(partialDraft.data.excluded[2].message, /valid Solana token address|Solana token address/);
  assert.equal((await trades(partialUser, partialStock)).length, 0);
  const partialConfirm = { action: 'confirm', sessionId: partialStock.sessionId, previewToken: partialDraft.data.previewToken };
  assert.deepEqual((await partialUser.json(partialPath, partialConfirm)).data, { imported: 1, repeated: false });
  assert.equal((await trades(partialUser, partialStock))[0].netValueCents, '60000');
  assert.deepEqual((await partialUser.json(partialPath, partialBody)).data, { imported: 1, repeated: true });
  const noEligible = await partialUser.json(partialPath, { ...partialBody, budgetUsd: '400', items: [{ mint: mint(8), weight: '100' }] });
  assert.equal(noEligible.status, 200);
  assert.equal(noEligible.data.previewToken, null);
  assert.equal(noEligible.data.excluded.length, 1);
  assert.equal((await trades(partialUser, partialStock)).length, 1);

  const crypto = await alice.create('crypto');
  const cryptoEndpoint = `/api/demo-portfolios/${crypto.id}/import`;
  const legacy = { sessionId: crypto.sessionId, items: [{ mint: mint(8), quantity: '0.5' }] };
  assert.equal((await alice.json(cryptoEndpoint, legacy)).status, 200);
  assert.equal((await alice.json(cryptoEndpoint, legacy)).data.repeated, true);
  assert.equal((await trades(alice, crypto))[0].quantityUnits, '50000000');
  const fifty = Array.from({ length: 50 }, (_, index) => ({ mint: mint(index + 10), weight: '2' }));
  const fiftyDraft = await alice.json(cryptoEndpoint, { action: 'preview', items: fifty, budgetUsd: '500', sessionId: crypto.sessionId });
  assert.equal(fiftyDraft.status, 200);
  const confirmFifty = { action: 'confirm', previewToken: fiftyDraft.data.previewToken, sessionId: crypto.sessionId };
  // Force a second-row write failure and verify the whole confirmation rolls back.
  await postgres.prepare(`ALTER TABLE token_monitor.demo_portfolio_trades ADD CONSTRAINT test_trade_failure CHECK (asset_mint <> '${mint(11)}')`).run();
  assert.equal((await alice.json(cryptoEndpoint, confirmFifty)).status, 503);
  assert.equal((await trades(alice, crypto)).length, 1);
  await postgres.prepare('ALTER TABLE token_monitor.demo_portfolio_trades DROP CONSTRAINT test_trade_failure').run();
  assert.equal((await alice.json(cryptoEndpoint, confirmFifty)).data.imported, 50);
  assert.equal((await alice.json(`/api/demo-portfolios/${crypto.id}/trades?limit=100`)).data.trades.length, 51);
  console.log('Portfolio import HTTP integration passed for auth, sizing, market data, replay, rollback and 50 assets.');

  if (process.env.TEST_CHROME_PATH) {
    const { verifyImportInBrowser } = await import('./verify_portfolio_import_browser.mjs');
    for (const width of [390, 1365]) for (const theme of ['standard', 'orange']) {
      const browserUser = new Client();
      await browserUser.signIn(true);
      const portfolio = await browserUser.create('stocks');
      await verifyImportInBrowser(origin, browserUser.cookies, { nvda: mint(1), aapl: mint(2), width, theme });
      const browserTrades = await trades(browserUser, portfolio);
      assert.equal(browserTrades.length, 3);
      assert.equal(browserTrades.reduce((sum, trade) => sum + BigInt(trade.netValueCents), 0n), 75_000n);
      console.log(`Browser import passed: ${width}px/${theme}, persisted receipt, staged files, full/partial confirmations.`);
      // Persist three explicit synthetic valuations for the actual server-rendered account page.
      await postgres.prepare('DELETE FROM token_monitor.demo_portfolio_snapshots WHERE portfolio_id = ?').run(portfolio.id);
      for (const [ageHours, value] of [[48, '90000'], [2, '105000'], [1, '110000']]) {
        await postgres.prepare(`INSERT INTO token_monitor.demo_portfolio_snapshots
          (id, portfolio_id, session_id, cash_balance_cents, positions_value_cents, portfolio_value_cents,
           realized_pnl_cents, unrealized_pnl_cents, observed_at, data_source)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(randomUUID(), portfolio.id, portfolio.sessionId,
            '25000', String(BigInt(value) - 25000n), value, '0', String(BigInt(value) - 100000n),
            Date.now() - ageHours * 3600000, 'Synthetic account chart fixture');
      }
      const { verifyAccountSummaryInBrowser } = await import('./verify_account_summary_browser.mjs');
      await verifyAccountSummaryInBrowser(origin, browserUser.cookies, { width, theme });

    }
  }
} catch (error) {
  process.exitCode = 1;
  console.error(error);
  throw error;
} finally {
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
  await app?.close();
  await cleanup();
}
