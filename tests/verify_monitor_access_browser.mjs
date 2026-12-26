import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const origin = process.env.TEST_PUBLIC_ORIGIN || 'http://127.0.0.1:3174';
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(origin).hostname), 'Fixtures require a local server');
const mint = 'So11111111111111111111111111111111111111112';
const fixtureKey = 'monitor-browser-fixture-key';
// Zero-value synthetic transfer used only to expose history pagination controls.
const fixtureTransaction = { id: 'fixture-transfer', signature: '2'.repeat(88), type: 'TRANSFER', wallet: mint, tokenAmount: 0, solAmount: 0, timestamp: 1735689600, blockTime: 1735689600 };
const accepted = { transactions: [fixtureTransaction], fetchedAt: 1735689600000, lastSignature: 'fixture-cursor', rawCount: 0, hasMore: true };
const decisions = [
  [401, 'MONITOR_SIGN_IN_REQUIRED', 'Sign in to use'],
  [403, 'MONITOR_PAID_PLAN_REQUIRED', 'active Standard or Premium'],
  [503, 'MONITOR_ACCESS_UNAVAILABLE', 'temporarily unavailable'],
];
const browser = await chromium.launch({ executablePath: process.env.TEST_CHROME_PATH, headless: true });
const captures = process.env.TEST_CAPTURE_DIR;
let passed = 0;

async function scenario(width, theme, history) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const state = { requests: 0, streams: 0, stored: false, saved: 0, errors: [] };
  page.on('pageerror', error => state.errors.push(error.message));
  await context.addInitScript(({ theme, mint }) => {
    localStorage.setItem('tm-theme', theme);
    localStorage.setItem('lastTokenAddress', mint);
  }, { theme, mint });
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/api/transactions') {
      state.requests++;
      return history(route, state);
    }
    if (url.pathname === '/api/stream') {
      state.streams++;
      return route.fulfill({ contentType: 'text/event-stream', body: 'data: ' + JSON.stringify({ type: 'error', message: 'Fixture subscription unavailable' }) + '\n\n' });
    }
    if (url.pathname === '/api/helius-key') {
      if (route.request().method() === 'POST') {
        assert.equal(route.request().postDataJSON().apiKey, fixtureKey);
        state.stored = true;
        state.saved++;
      }
      return route.fulfill({ json: { hasKey: state.stored } });
    }
    if (url.pathname === '/api/auth/session') return route.fulfill({ json: null });
    if (url.pathname === '/api/token-info') return route.fulfill({ status: 503, json: { error: 'Fixture metadata unavailable' } });
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: {} });
    return route.continue();
  });
  return { context, page, state };
}

async function openMonitor(page, mode) {
  assert.equal((await page.goto(origin + '/monitor', { waitUntil: 'domcontentloaded', timeout: 120000 })).status(), 200);
  // The saved value is applied by React's effect: wait for hydration before interacting.
  await page.waitForFunction(mint => document.querySelector('input[placeholder="Enter Pump.fun mint address..."]')?.value === mint, mint);
  if (mode === 'all') await page.getByRole('button', { name: 'Historical Data', exact: true }).click();
}

async function denied(page, state, status, expected, requests, wait) {
  const alert = page.getByRole('alert').filter({ hasText: expected });
  await alert.waitFor();
  assert.match(await alert.innerText(), /own Helius API key/);
  if (status !== 503) assert.equal(await alert.getByRole('link').getAttribute('href'), status === 401 ? '/account' : '/pricing');
  await page.getByRole('button', { name: 'Start Monitoring', exact: true }).waitFor();
  if (wait) await page.waitForTimeout(11000);
  assert.equal(state.requests, requests, 'No recurring requests after access denial');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth <= 1), 'No horizontal page overflow');
}

try {
  if (captures) await mkdir(captures, { recursive: true });
  for (const width of [390, 1365]) for (const theme of ['standard', 'orange']) {
    for (const [status, code, expected] of decisions) for (const mode of ['live', 'all']) {
      const { context, page, state } = await scenario(width, theme, route => route.fulfill({ status, json: { code, error: 'Fixture denial' } }));
      try {
        await openMonitor(page, mode);
        await page.getByRole('button', { name: 'Start Monitoring', exact: true }).click();
        await denied(page, state, status, expected, 1, width === 390 && theme === 'standard' && mode === 'live');
        assert.equal(state.streams, 0, 'Denied preflight never opens an upstream stream');
        if (captures && status === 403 && mode === 'live') await page.screenshot({ path: resolve(captures, `monitor-access-${width}-${theme}.png`), fullPage: true });
        assert.deepEqual(state.errors, []);
        console.log('PASS initial denial', width, theme, status, mode); passed++;
      } finally { await context.close(); }
      if (process.env.TEST_BASELINE_ONLY) throw new Error('Baseline unexpectedly passed the access assertion');
    }
    for (const mode of ['live', 'all']) {
      const { context, page, state } = await scenario(width, theme, (route, state) => state.requests === 1
        ? route.fulfill({ json: accepted })
        : route.fulfill({ status: 403, json: { code: 'MONITOR_PAID_PLAN_REQUIRED' } }));
      try {
        await openMonitor(page, mode);
        await page.getByRole('button', { name: 'Start Monitoring', exact: true }).click();
        if (mode === 'all') await page.getByRole('button', { name: 'Load 100 older transactions', exact: true }).click();
        await denied(page, state, 403, 'active Standard or Premium', 2, width === 390 && theme === 'standard');
        assert.equal(state.streams, mode === 'live' ? 1 : 0);
        assert.deepEqual(state.errors, []);
        console.log('PASS revoked access', width, theme, mode); passed++;
      } finally { await context.close(); }
    }
    {
      const { context, page, state } = await scenario(width, theme, (route, state) => {
        assert.equal(state.stored, true, 'Own key saved before history request');
        return route.fulfill({ json: accepted });
      });
      try {
        await openMonitor(page, 'all');
        await page.getByPlaceholder('Enter your Helius API key to use your own quota...').fill(fixtureKey);
        await page.getByRole('button', { name: 'Start Monitoring', exact: true }).click();
        await page.getByRole('button', { name: 'Stop Monitoring', exact: true }).click();
        assert.equal(state.saved, 1); assert.equal(state.requests, 1); assert.equal(state.streams, 0);
        assert.equal(await page.getByRole('alert').filter({ hasText: 'shared Helius key' }).count(), 0);
        assert.deepEqual(state.errors, []);
        console.log('PASS own-key UI flow', width, theme); passed++;
      } finally { await context.close(); }
    }
    {
      const { context, page, state } = await scenario(width, theme, () => { throw new Error('Pricing must not request history'); });
      try {
        assert.equal((await page.goto(origin + '/pricing', { waitUntil: 'domcontentloaded', timeout: 120000 })).status(), 200);
        const table = page.getByRole('table');
        const row = label => table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: new RegExp('^' + label) }) });
        for (const period of ['30 days', 'Annual Save 16.67%']) {
          await page.getByRole('button', { name: period, exact: true }).click();
          assert.deepEqual(await row('Live Monitor').locator('.tm-cell-value').allTextContents(), ['Own Helius key', 'Shared or own Helius key', 'Shared or own Helius key']);
          assert.deepEqual(await row('Wallet Radar').locator('.tm-cell-value').allTextContents(), ['Included', 'Included', 'Included']);
        }
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth <= 1));
        assert.deepEqual(state.errors, []);
        console.log('PASS monitor pricing policy', width, theme); passed++;
      } finally { await context.close(); }
    }
  }
  console.log(`Verified ${passed} monitor access browser scenarios`);
} finally { await browser.close(); }
