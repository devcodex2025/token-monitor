import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const origin = process.env.TEST_PUBLIC_ORIGIN || 'http://127.0.0.1:3187';
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(origin).hostname));
const browser = await chromium.launch({ executablePath: process.env.TEST_CHROME_PATH, headless: true });
const mint = 'So11111111111111111111111111111111111111112';
let passed = 0;
try {
  if (process.env.TEST_CAPTURE_DIR) await mkdir(process.env.TEST_CAPTURE_DIR, { recursive: true });
  for (const width of [390, 1365]) for (const theme of ['standard', 'orange']) {
    for (const profile of ['guest', 'free', 'standard', 'premium']) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      try {
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.setDefaultTimeout(20000);
        const plan = profile === 'guest' ? 'free' : profile;
        const count = plan === 'free' ? 10 : plan === 'standard' ? 50 : 200;
        let belowLimit = false;
        let monitorAllowed = false;
        const portfolio = { id: 'fixture-portfolio', userId: 'fixture-user', portfolioType: 'crypto', sessionId: 'fixture-session', initialCapitalCents: '10000000', cashBalanceCents: '10000000', reservedCashCents: '0', status: 'active' };
        const items = Array.from({ length: count }, (_, i) => ({ assetId: 'asset-' + i, note: '', addedAt: '2026-01-01T00:00:00Z' }));
        await context.addInitScript(({ theme, mint, items }) => {
          localStorage.setItem('tm-theme', theme);
          localStorage.setItem('lastTokenAddress', mint);
          localStorage.setItem('tm_guest_watchlist_v1', JSON.stringify(items));
        }, { theme, mint, items });
        await context.route('**/*', route => {
          const url = new URL(route.request().url());
          if (url.origin !== origin) return route.abort();
          if (!url.pathname.startsWith('/api/')) return route.continue();
          const reply = json => route.fulfill({ json });
          const n = belowLimit ? 0 : count;
          if (url.pathname === '/api/auth/session') return reply(profile === 'guest' ? null : { user: { id: 'fixture-user', name: 'Fixture' }, expires: '2099-01-01T00:00:00Z' });
          if (url.pathname === '/api/billing') return reply({ account: profile === 'guest' ? null : { plan, until: null, source: 'grant' } });
          if (url.pathname === '/api/watchlist') return reply({ items: items.slice(0, n) });
          if (url.pathname === '/api/stocks/watchlist') return reply({ items: Array.from({ length: n }, (_, i) => ({ mintAddress: 'stock-' + i, name: 'Stock ' + i, createdAt: 0 })) });
          if (url.pathname === '/api/demo-portfolios') return reply({ portfolios: [portfolio], plan });
          if (url.pathname.endsWith('/positions')) return reply({ positions: Array.from({ length: count }, (_, i) => ({ id: 'p-' + i, assetMint: 'asset-' + i, assetName: 'Asset ' + i, assetSymbol: 'A' + i, quantityUnits: '100000000' })) });
          if (url.pathname === '/api/transactions') {
            if (monitorAllowed || plan !== 'free') return reply({ transactions: [], hasMore: false });
            return route.fulfill({ status: profile === 'guest' ? 401 : 403, json: { code: profile === 'guest' ? 'MONITOR_SIGN_IN_REQUIRED' : 'MONITOR_PAID_PLAN_REQUIRED' } });
          }
          if (url.pathname === '/api/helius-key') {
            if (route.request().method() === 'POST') monitorAllowed = true;
            return reply({ hasKey: monitorAllowed });
          }
          if (url.pathname === '/api/stream') return route.fulfill({ contentType: 'text/event-stream', body: 'data: {"type":"error","code":"MONITOR_POLLING_ONLY","message":"Fixture"}\n\n' });
          return reply({});
        });
        const checkCards = async (region, required) => {
          await region.waitFor();
          assert.equal(await region.getByRole('article').count(), 3);
          await region.getByText(required + ' is the minimum plan required to unlock this feature.', { exact: true }).waitFor();
          const card = region.getByRole('article', { name: required + ' plan', exact: true });
          await card.getByText('Minimum required plan', { exact: false }).waitFor();
          const link = card.getByRole('link', { name: 'View ' + required + ' plan' });
          assert.equal(await link.getAttribute('href'), '/pricing#plan-' + required.toLowerCase());
          await link.focus();
          assert.ok(await link.evaluate(el => el === document.activeElement));
          assert.ok(await region.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
          for (const card of await region.getByRole('article').all()) assert.ok(await card.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
        };

        assert.equal((await page.goto(origin + '/watchlist', { waitUntil: 'domcontentloaded', timeout: 120000 })).status(), 200);
        const tokens = page.getByRole('region', { name: 'Plans for More watched tokens', exact: true });
        const stocks = page.getByRole('region', { name: 'Plans for More watched tokenized stocks', exact: true });
        if (plan !== 'premium') {
          await checkCards(tokens, plan === 'free' ? 'Standard' : 'Premium');
          await checkCards(stocks, plan === 'free' ? 'Standard' : 'Premium');
        } else {
          await page.getByText('Premium allows 200 assets.', { exact: false }).first().waitFor();
          assert.equal(await tokens.count(), 0);
        }
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        if (profile !== 'guest') {
          belowLimit = true;
          await page.reload({ waitUntil: 'domcontentloaded' });
          await page.getByText('No favorites yet.', { exact: false }).waitFor();
          assert.equal(await tokens.count(), 0);
          assert.equal(await stocks.count(), 0);
          await page.goto(origin + '/portfolios/crypto', { waitUntil: 'domcontentloaded' });
          await page.getByRole('heading', { name: 'JSON batch import', exact: true }).waitFor();
          const positions = page.getByRole('region', { name: 'Plans for More open demo positions' });
          if (plan !== 'premium') await checkCards(positions, plan === 'free' ? 'Standard' : 'Premium');
          else assert.equal(await positions.count(), 0);
          const importer = page.locator('#json-import');
          if (plan === 'premium') {
            await importer.getByText('Choose JSON files', { exact: true }).waitFor();
            assert.equal(await importer.getByRole('article').count(), 0);
          } else {
            await checkCards(importer.getByRole('region', { name: 'Plans for JSON batch import' }), 'Premium');
            assert.equal(await importer.locator('input[type=file]').count(), 0);
            if (process.env.TEST_CAPTURE_DIR && profile === 'standard') await importer.screenshot({ path: `${process.env.TEST_CAPTURE_DIR}/feature-import-${width}-${theme}.png` });
          }
        }
        await page.goto(origin + '/monitor', { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(mint => document.querySelector('input[placeholder="Paste a Solana mint"]')?.value === mint, mint);
        await page.getByRole('button', { name: 'Start Monitoring', exact: true }).click();
        const monitor = page.getByRole('region', { name: 'Plans for Live Monitor with the shared Helius key' });
        if (plan === 'free') {
          await checkCards(monitor, 'Standard');
          if (process.env.TEST_CAPTURE_DIR && profile === 'free') await monitor.screenshot({ path: `${process.env.TEST_CAPTURE_DIR}/feature-monitor-${width}-${theme}.png` });
        } else {
          await page.getByRole('button', { name: 'Stop Monitoring', exact: true }).waitFor();
          assert.equal(await monitor.count(), 0);
        }
        assert.deepEqual(errors, []);
        console.log('PASS feature cards', width, theme, profile); passed++;
      } catch (error) {
        console.error('Failed profile', width, theme, profile);
        console.error((await context.pages()[0]?.locator('body').innerText())?.slice(-7000));
        throw error;
      } finally { await context.close(); }
    }
  }
  console.log(`PASS ${passed} feature plan browser profiles`);
} finally { await browser.close(); }
