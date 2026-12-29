import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { encode } from 'next-auth/jwt';
import { upsertAuthUser } from '../lib/authDb';
import { createOrGetPortfolio, getRawDatabase, type DemoPortfolio } from '../lib/portfolioDb';
import { localDatabase } from './localDatabase';
import { withNextRequestContext } from './nextRequestContext';

test('Skill JSON passes the real demo import preview/confirm contract', async (t) => {
  if (!process.env.TEST_DATABASE_URL) throw new Error('Run with release/local_postgres.py');
  t.after(await localDatabase());
  const root = fileURLToPath(new URL('../', import.meta.url));
  const directory = mkdtempSync(path.join(tmpdir(), 'tm-skill-import-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const require = createRequire(import.meta.url);
  let blockedHttp = 0;
  for (const name of ['node:http', 'node:https']) {
    const transport = require(name);
    for (const method of ['request', 'get']) t.mock.method(transport, method, () => {
      blockedHttp++; throw new Error('Offline Skill import prohibits HTTP');
    });
  }
  t.mock.method(globalThis, 'fetch', async () => { blockedHttp++; throw new Error('Offline Skill import prohibits fetch'); });
  const origin = 'http://localhost:3100';
  const secret = 'skill-import-fixture';
  Object.assign(process.env, { NEXTAUTH_URL: origin, NEXTAUTH_SECRET: secret, COINGECKO_PRO_API_KEY: 'offline-skill-import' });
  const normalized = new Map<string, Array<{ mint: string; weight: string }>>();
  for (const type of ['crypto', 'stocks']) {
    const result = spawnSync(process.execPath, [path.join(root, 'node_modules/tsx/dist/cli.mjs'),
      path.join(root, '.agents/skills/token-monitor-portfolio/scripts/validate.ts'), '--repo', root,
      '--type', type, '--file', path.join(root, `public/examples/demo-${type}-example.json`)],
    { cwd: directory, encoding: 'utf8', timeout: 20000 });
    assert.equal(result.status, 0, result.stderr);
    normalized.set(type, JSON.parse(result.stdout));
  }
  const stockRows = normalized.get('stocks')!;
  const cryptoRows = normalized.get('crypto')!;
  // Asset identities come from syntax examples; all catalog labels/prices below are synthetic test data.
  const assets = stockRows.map((row, index) => ({ mintAddress: row.mint, tokenTicker: `FIX${index}x`, underlyingTicker: `FIX${index}`, companyName: `Stock fixture ${index}` }));
  const global = globalThis as typeof globalThis & { __tokenStockDiscovery?: unknown; __cgInFlight?: unknown };
  const saved = { discovery: global.__tokenStockDiscovery, inFlight: global.__cgInFlight };
  global.__tokenStockDiscovery = { assets, checkedAt: Date.now(), sourceStatus: 'fixture', coverageLimitations: [] };
  global.__cgInFlight = new class extends Map {
    get(key: string) {
      const match = /^cg:coingecko-pro:(simple_price|tokens_multi|onchain_price):(.+)$/.exec(key);
      if (!match) return super.get(key);
      const addresses = decodeURIComponent(match[2]).split(',');
      const timestamp = Math.floor(Date.now() / 1000);
      const data = match[1] === 'simple_price'
        ? Object.fromEntries(addresses.map(address => [address, { usd: 10, last_updated_at: timestamp }]))
        : match[1] === 'onchain_price'
          ? { data: { attributes: { token_prices: Object.fromEntries(addresses.map(address => [address, '10'])), last_trade_timestamp: Object.fromEntries(addresses.map(address => [address, String(timestamp)])) } } }
          : { data: addresses.map(address => ({ id: address, type: 'token', attributes: { address, name: 'Synthetic import fixture', symbol: assets.find(asset => asset.mintAddress === address)?.tokenTicker ?? 'FIX' } })), included: [] };
      return Promise.resolve({ data, cached: false, fetchedAt: Date.now(), expiresAt: Date.now() + 60000 });
    }
  }();
  t.after(() => { global.__tokenStockDiscovery = saved.discovery; global.__cgInFlight = saved.inFlight; });
  const { POST } = require('../app/api/demo-portfolios/[id]/import/route.ts') as typeof import('../app/api/demo-portfolios/[id]/import/route');
  const { GET: trades } = require('../app/api/demo-portfolios/[id]/trades/route.ts') as typeof import('../app/api/demo-portfolios/[id]/trades/route');
  const { NextRequest } = require('next/server') as typeof import('next/server');
  const db = getRawDatabase();
  const alice = await upsertAuthUser({ provider: 'google', providerSubject: 'skill-import-alice' });
  const bob = await upsertAuthUser({ provider: 'google', providerSubject: 'skill-import-bob' });
  for (const user of [alice, bob]) await db.prepare('INSERT INTO token_monitor.premium_grants VALUES (?, ?, ?)').run(user.id, Date.now(), 'offline Skill import');
  const tokens = new Map(await Promise.all([alice, bob].map(async user => [user.id, await encode({ secret, token: { id: user.id } })] as const)));
  const portfolios = new Map<string, DemoPortfolio>();
  for (const type of ['crypto', 'stocks'] as const) portfolios.set(type, await createOrGetPortfolio({ userId: alice.id, portfolioType: type, startingCapitalCents: 100000n }));
  const bobPortfolio = await createOrGetPortfolio({ userId: bob.id, portfolioType: 'crypto', startingCapitalCents: 100000n });
  async function call(portfolio: DemoPortfolio, body: unknown, userId = alice.id) {
    const headers = new Headers({ 'content-type': 'application/json' });
    if (userId) headers.set('cookie', `next-auth.session-token=${tokens.get(userId)}`);
    const request = new NextRequest(`${origin}/api/demo-portfolios/${portfolio.id}/import`, { method: 'POST', headers, body: JSON.stringify(body) });
    const response = await withNextRequestContext(request, () => POST(request, { params: Promise.resolve({ id: portfolio.id }) }));
    return { status: response.status, body: await response.json() };
  }
  const preview = (portfolio: DemoPortfolio, items: unknown, allowPartial = false) => ({ action: 'preview', sessionId: portfolio.sessionId, items, budgetUsd: '1000', allowPartial });
  const confirm = (portfolio: DemoPortfolio, token: string) => ({ action: 'confirm', sessionId: portfolio.sessionId, previewToken: token });
  async function counts() {
    return db.prepare(`SELECT (SELECT count(*) FROM token_monitor.demo_portfolio_trades) AS trades,
      (SELECT count(*) FROM token_monitor.demo_portfolio_imports) AS receipts,
      (SELECT count(*) FROM token_monitor.demo_portfolio_positions) AS positions`).get();
  }
  await t.test('bad weights/addresses,duplicates,class mismatch and oversize cause no trades', async () => {
    const portfolio = portfolios.get('crypto')!;
    const before = await counts();
    for (const rows of [[{ ...cryptoRows[0], weight: '99' }], [{ mint: 'invalid', weight: '100' }],
      [{ ...cryptoRows[0], weight: '60' }, { ...cryptoRows[0], weight: '40' }], stockRows]) {
      assert.equal((await call(portfolio, preview(portfolio, rows))).status, 400);
    }
    assert.equal((await call(portfolio, preview(portfolio, [{ ...cryptoRows[0], weight: '100', padding: 'x'.repeat(17000) }]))).status, 413);
    assert.deepEqual(await counts(), before);
  });
  await t.test('both classes preview without writes,confirm once,and expose persisted owned history', async () => {
    for (const type of ['stocks', 'crypto']) {
      const portfolio = portfolios.get(type)!;
      const items = normalized.get(type)!;
      const before = await counts();
      const staged = await call(portfolio, preview(portfolio, items));
      assert.equal(staged.status, 200, JSON.stringify(staged.body));
      assert.equal(staged.body.rows.length, 2);
      assert.deepEqual(await counts(), before);
      assert.equal((await call(portfolio, confirm(portfolio, staged.body.previewToken), bob.id)).status, 404);
      assert.equal((await call(bobPortfolio, confirm(bobPortfolio, staged.body.previewToken), bob.id)).status, 409);
      const results = await Promise.all([call(portfolio, confirm(portfolio, staged.body.previewToken)), call(portfolio, confirm(portfolio, staged.body.previewToken))]);
      assert.ok(results.every(result => result.status === 200), JSON.stringify(results));
      assert.equal(results.filter(result => result.body.repeated).length, 1);
      assert.equal((await call(portfolio, preview(portfolio, [...items].reverse()))).body.repeated, true);
      const request = new NextRequest(`${origin}/api/demo-portfolios/${portfolio.id}/trades`, { headers: { cookie: `next-auth.session-token=${tokens.get(alice.id)}` } });
      const response = await withNextRequestContext(request, () => trades(request, { params: Promise.resolve({ id: portfolio.id }) }));
      const history = await response.json();
      assert.equal(history.trades.length, 2);
      assert.equal(history.trades.reduce((total: bigint, row: { netValueCents: string }) => total + BigInt(row.netValueCents), 0n), 100000n);
      const cash = await db.prepare('SELECT cash_balance_cents FROM token_monitor.demo_portfolios WHERE id = ?').get(portfolio.id);
      assert.deepEqual(cash, { cash_balance_cents: '0' });
      const ledger = await db.prepare(`SELECT CAST(SUM(CAST(credit_cash_cents AS BIGINT) - CAST(debit_cash_cents AS BIGINT)) AS TEXT) AS balance
        FROM token_monitor.demo_portfolio_ledger WHERE portfolio_id = ? AND session_id = ?`).get(portfolio.id, portfolio.sessionId);
      assert.deepEqual(ledger, { balance: '0' });
      assert.deepEqual(await db.prepare('SELECT count(*) AS count FROM token_monitor.demo_portfolio_positions WHERE portfolio_id = ? AND session_id = ?').get(portfolio.id, portfolio.sessionId), { count: 2 });
    }
  });
  await t.test('partial import excludes unknown stock without reallocating its weight', async () => {
    const portfolio = await createOrGetPortfolio({ userId: bob.id, portfolioType: 'stocks', startingCapitalCents: 100000n });
    const staged = await call(portfolio, preview(portfolio, [{ ...stockRows[0], weight: '60' }, { ...cryptoRows[0], weight: '40' }], true), bob.id);
    assert.equal(staged.status, 200);
    assert.equal(staged.body.importableWeight, '60');
    assert.equal(staged.body.excluded.length, 1);
    assert.equal(staged.body.remainingUsd, '400.00');
    assert.equal((await call(portfolio, confirm(portfolio, staged.body.previewToken), bob.id)).body.imported, 1);
    assert.deepEqual(await db.prepare('SELECT cash_balance_cents FROM token_monitor.demo_portfolios WHERE id = ?').get(portfolio.id), { cash_balance_cents: '40000' });
  });
  await t.test('downgrade between preview and confirm denies execution without mutation', async () => {
    const staged = await call(bobPortfolio, preview(bobPortfolio, cryptoRows), bob.id);
    assert.equal(staged.status, 200);
    const before = await counts();
    await db.prepare('DELETE FROM token_monitor.premium_grants WHERE user_id = ?').run(bob.id);
    assert.equal((await call(bobPortfolio, confirm(bobPortfolio, staged.body.previewToken), bob.id)).status, 403);
    assert.deepEqual(await counts(), before);
    assert.deepEqual(await db.prepare('SELECT cash_balance_cents FROM token_monitor.demo_portfolios WHERE id = ?').get(bobPortfolio.id), { cash_balance_cents: '100000' });
    assert.equal((await call(bobPortfolio, preview(bobPortfolio, cryptoRows), '')).status, 401);
  });
  assert.equal(blockedHttp, 0, 'No upstream calls may escape fixtures');
});
