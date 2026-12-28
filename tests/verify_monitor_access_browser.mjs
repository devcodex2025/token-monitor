import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const origin = process.env.TEST_PUBLIC_ORIGIN || 'http://127.0.0.1:3174';
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(origin).hostname), 'Fixtures require a loopback origin');
// Replay a deployed /monitor document without a listener or any provider I/O.
// Only public page/static bodies belong in this external fixture, never headers.
const fixture = process.env.TEST_MONITOR_ASSET_FIXTURE
  ? JSON.parse(readFileSync(process.env.TEST_MONITOR_ASSET_FIXTURE, 'utf8').replace(/^\uFEFF/, '')) : null;
if (fixture) {
  assert.equal(fixture.documentPath, '/monitor');
  assert.match(fixture.source, /^[a-f0-9]{40}$/);
  assert.equal(typeof fixture.html, 'string');
  assert.ok(!fixture.html.includes('_vercel_share='));
  assert.ok(Object.keys(fixture.assets).length > 0);
  assert.equal(process.env.TEST_QUOTA_RECOVERY_ONLY, '1', 'Snapshot mode covers Monitor recovery only');
}
const mint = 'So11111111111111111111111111111111111111112';
const fixtureKey = 'monitor-browser-fixture-key';
// Zero-value synthetic transfer used only to expose history pagination controls.
const fixtureTransaction = { id: 'fixture-transfer', signature: '2'.repeat(88), type: 'TRANSFER', wallet: mint, tokenAmount: 0, solAmount: 0, timestamp: 1735689600, blockTime: 1735689600 };
const accepted = { transactions: [fixtureTransaction], fetchedAt: 1735689600000, lastSignature: 'fixture-cursor', rawCount: 0, hasMore: true };
const decisions = [
  [401, 'MONITOR_SIGN_IN_REQUIRED', 'Sign in to use'],
  [403, 'MONITOR_PAID_PLAN_REQUIRED', 'active Standard or Premium'],
  [503, 'MONITOR_ACCESS_UNAVAILABLE', 'temporarily unavailable'],
  [503, 'MONITOR_QUOTA_UNAVAILABLE', 'Shared monitor quota is temporarily unavailable'],
  [429, 'MONITOR_QUOTA_EXCEEDED', 'shared monitor quota is exhausted'],
];
const browser = await chromium.launch({ executablePath: process.env.TEST_CHROME_PATH, headless: true });
const captures = process.env.TEST_CAPTURE_DIR;
const baselineOnly = process.env.TEST_BASELINE_ONLY === '1';
const recoveryOnly = process.env.TEST_QUOTA_RECOVERY_ONLY === '1';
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
      return route.fulfill({ contentType: 'text/event-stream', body: 'data: ' + JSON.stringify({ type: 'error', code: 'MONITOR_POLLING_ONLY', message: 'Fixture subscription unavailable' }) + '\n\n' });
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
    if (fixture) {
      if (url.pathname === fixture.documentPath && route.request().isNavigationRequest()) {
        return route.fulfill({ contentType: 'text/html', body: fixture.html });
      }
      const asset = fixture.assets[url.pathname];
      if (asset && url.pathname.startsWith('/_next/static/')) {
        return route.fulfill({ contentType: asset.contentType, body: asset.body });
      }
      // An incomplete snapshot must never silently use a server/network fallback.
      return route.abort();
    }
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
  if (status === 401 || status === 403) assert.equal(await alert.getByRole('link').getAttribute('href'), status === 401 ? '/account' : '/pricing');
  await page.getByRole('button', { name: 'Start Monitoring', exact: true }).waitFor();
  if (wait) await page.waitForTimeout(11000);
  assert.equal(state.requests, requests, 'No recurring requests after access denial');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth <= 1), 'No horizontal page overflow');
}

try {
  if (captures) await mkdir(captures, { recursive: true });
  scenarios: for (const width of [390, 1365]) for (const theme of ['standard', 'orange']) {
    if (!recoveryOnly) {
    for (const [status, code, expected] of decisions.filter(([, code]) => !baselineOnly || code === 'MONITOR_QUOTA_EXCEEDED')) for (const mode of ['live', 'all']) {
      const { context, page, state } = await scenario(width, theme, route => route.fulfill({ status, json: { code, scope: 'shared', error: 'Fixture denial' } }));
      try {
        await openMonitor(page, mode);
        await page.getByRole('button', { name: 'Start Monitoring', exact: true }).click();
        await denied(page, state, status, expected, 1, width === 390 && theme === 'standard' && mode === 'live');
        assert.equal(state.streams, 0, 'Denied preflight never opens an upstream stream');
        if (captures && status === 403 && mode === 'live') await page.screenshot({ path: resolve(captures, `monitor-access-${width}-${theme}.png`), fullPage: true });
        assert.deepEqual(state.errors, []);
        console.log('PASS initial denial', width, theme, status, mode); passed++;
      } finally { await context.close(); }
      if (baselineOnly) break scenarios;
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
    for (const [status, code, scope, expected] of [
      [503, 'MONITOR_QUOTA_UNAVAILABLE', undefined, 'Shared monitor quota is temporarily unavailable'],
      [429, 'MONITOR_QUOTA_EXCEEDED', 'account', 'Your shared monitor quota is exhausted'],
      [429, 'MONITOR_QUOTA_EXCEEDED', 'shared', 'shared monitor quota is exhausted'],
    ]) for (const mode of ['live', 'all']) {
      const { context, page, state } = await scenario(width, theme, (route, state) => state.requests === 1
        ? route.fulfill({ json: accepted }) : route.fulfill({ status, json: { code, scope } }));
      try {
        await openMonitor(page, mode);
        await page.getByRole('button', { name: 'Start Monitoring', exact: true }).click();
        if (mode === 'all') await page.getByRole('button', { name: 'Load 100 older transactions', exact: true }).click();
        await denied(page, state, status, expected, 2, false);
        assert.deepEqual(state.errors, []);
        console.log('PASS quota after start', width, theme, code, scope, mode); passed++;
      } finally { await context.close(); }
    }
    for (const mode of ['live', 'all']) {
      let release;
      const pending = new Promise(resolve => { release = resolve; });
      const { context, page, state } = await scenario(width, theme, async (route, state) => {
        if (state.requests === 1 && mode === 'live' || state.requests === 2 && mode === 'all') {
          await pending;
          return route.fulfill({ status: 429, json: { code: 'MONITOR_QUOTA_EXCEEDED', scope: 'account' } }).catch(() => {});
        }
        return route.fulfill({ json: accepted });
      });
      try {
        await openMonitor(page, mode);
        await page.getByRole('button', { name: 'Start Monitoring', exact: true }).click();
        if (mode === 'all') await page.getByRole('button', { name: 'Load 100 older transactions', exact: true }).click();
        await page.waitForFunction(n => window.__unused === n, 1, { timeout: 100 }).catch(() => {});
        if (mode === 'live') {
          // The initial loading UI has no Stop control; navigation triggers unmount cleanup.
          await page.goto(origin + '/pricing');
          release();
        } else {
          await page.getByRole('button', { name: 'Stop Monitoring', exact: true }).click();
          await page.getByRole('button', { name: 'Start Monitoring', exact: true }).click();
          await page.getByRole('button', { name: 'Stop Monitoring', exact: true }).waitFor();
          release();
          await page.waitForTimeout(500);
          assert.equal(await page.getByText('Your shared monitor quota is exhausted').count(), 0, 'Stale pagination must not stop new run');
        }
        console.log('PASS stale response isolation', width, theme, mode); passed++;
      } finally { release(); await context.close(); }
    }
    }
    for (const outcome of ['quota', 'unavailable', 'signed-out', 'free', 'network']) for (const mode of ['live', 'all']) {
      const failures = {
        quota: [429, 'MONITOR_QUOTA_EXCEEDED', 'Your shared monitor quota is exhausted'],
        unavailable: [503, 'MONITOR_QUOTA_UNAVAILABLE', 'Shared monitor quota is temporarily unavailable'],
        'signed-out': [401, 'MONITOR_SIGN_IN_REQUIRED', 'Sign in to use'],
        free: [403, 'MONITOR_PAID_PLAN_REQUIRED', 'active Standard or Premium'],
      };
      const { context, page, state } = await scenario(width, theme, (route, state) => {
        if (state.requests === 1) return route.fulfill({ status: 429, json: { code: 'MONITOR_RATE_LIMITED', retryAfterSeconds: 2 } });
        assert.equal(state.requests, 2, 'A terminal retry must not continue');
        if (outcome === 'network') return route.abort('failed');
        const [status, code] = failures[outcome];
        return route.fulfill({ status, json: { code, scope: 'account' } });
      });
      try {
        await openMonitor(page, mode);
        await page.clock.install();
        await page.getByRole('button', { name: 'Start Monitoring', exact: true }).click();
        await page.getByText('Helius rate limit. Retrying in 2 seconds.').waitFor();
        await page.clock.fastForward(2000);
        if (outcome === 'network') await page.getByText('Failed to fetch', { exact: true }).waitFor();
        else await page.getByRole('alert').filter({ hasText: failures[outcome][2] }).waitFor();
        const start = page.getByRole('button', { name: 'Start Monitoring', exact: true });
        await start.waitFor();
        assert.equal(await start.isEnabled(), true);
        assert.equal(await page.getByPlaceholder('Enter Pump.fun mint address...').isEnabled(), true);
        await page.clock.fastForward(60_000);
        assert.equal(state.requests, 2);
        assert.equal(state.streams, 0);
        assert.deepEqual(state.errors, []);
        if (captures && outcome === 'quota' && mode === 'live') await page.screenshot({ path: resolve(captures, `monitor-quota-${width}-${theme}.png`), fullPage: true });
        console.log('PASS retry terminal state', width, theme, outcome, mode); passed++;
      } finally { await context.close(); }
    }
    for (const stopBeforeReset of [false, true]) {
      const { context, page, state } = await scenario(width, theme, (route, state) => state.requests === 2
        ? route.fulfill({ status: 429, headers: { 'Retry-After': '600' }, json: { code: 'MONITOR_RATE_LIMITED', retryAfterSeconds: 600 } })
        : route.fulfill({ json: accepted }));
      try {
        await openMonitor(page, 'live');
        await page.clock.install();
        await page.getByRole('button', { name: 'Start Monitoring', exact: true }).click();
        await page.getByText('Helius rate limit. Retrying in 600 seconds.').waitFor();
        assert.equal(state.requests, 2);
        assert.equal(state.streams, 1);
        await page.getByRole('status').filter({ hasText: 'pause longer during rate limits' }).waitFor();
        await page.clock.fastForward(599_000);
        assert.equal(state.requests, 2, 'Live polling honors a long server cooldown');
        if (stopBeforeReset) await page.getByRole('button', { name: 'Stop Monitoring', exact: true }).click();
        await page.clock.fastForward(1000);
        if (stopBeforeReset) assert.equal(state.requests, 2, 'Stop cancels the live cooldown');
        else {
          await page.waitForFunction(() => !document.body.innerText.includes('Retrying in 600 seconds.'));
          assert.equal(state.requests, 3, 'Live polling resumes only at the reset');
          await page.getByRole('button', { name: 'Stop Monitoring', exact: true }).click();
        }
        await page.clock.fastForward(20_000);
        assert.equal(state.requests, stopBeforeReset ? 2 : 3);
        assert.deepEqual(state.errors, []);
        console.log('PASS live polling cooldown', width, theme, stopBeforeReset); passed++;
      } finally { await context.close(); }
    }
    {
      const { context, page, state } = await scenario(width, theme, (route, state) => {
        if (state.requests === 1) return route.fulfill({ json: accepted });
        const index = state.requests - 1;
        assert.ok(index <= 3, 'Only one shared page is fetched per interaction');
        const expected = index === 1 ? accepted.lastSignature : `shared-cursor-${index - 1}`;
        assert.equal(route.request().postDataJSON().before, expected, 'Shared cursor advances even through an empty parsed page');
        return route.fulfill({ json: { ...accepted, paginationMode: 'single-page', transactions: [], rawCount: 100,
          lastSignature: `shared-cursor-${index}`, hasMore: index < 3 } });
      });
      try {
        await openMonitor(page, 'all');
        await page.getByRole('button', { name: 'Start Monitoring', exact: true }).click();
        const load = page.getByRole('button', { name: 'Load 100 older transactions', exact: true });
        for (let index = 1; index <= 3; index++) {
          const response = page.waitForResponse(response => new URL(response.url()).pathname === '/api/transactions');
          await load.click();
          await response;
          await page.waitForFunction(() => !document.body.innerText.includes('Scanning history ('));
          assert.equal(state.requests, index + 1, 'Shared partial page is committed without an immediate next request');
        }
        assert.deepEqual(state.errors, []);
        console.log('PASS shared page and empty cursor progress', width, theme); passed++;
      } finally { await context.close(); }
    }
    if (recoveryOnly) continue;
    {
      const { context, page, state } = await scenario(width, theme, route => route.fulfill({ status: 429, json: { code: 'MONITOR_RATE_LIMITED', retryAfterSeconds: 600 } }));
      try {
        await openMonitor(page, 'all');
        await page.clock.install();
        await page.getByRole('button', { name: 'Start Monitoring', exact: true }).click();
        await page.getByText('Helius rate limit. Retrying in 600 seconds.').waitFor();
        await page.clock.fastForward(599_000);
        assert.equal(state.requests, 1, 'Long cooldown must not retry early');
        await page.getByRole('button', { name: 'Stop Monitoring', exact: true }).click();
        await page.clock.fastForward(2_000);
        assert.equal(state.requests, 1, 'Stop cancels cooldown');
        console.log('PASS long cooldown and stop', width, theme); passed++;
      } finally { await context.close(); }
    }
    {
      const { context, page, state } = await scenario(width, theme, (route, state) => state.requests === 1
        ? route.fulfill({ status: 429, headers: { 'Retry-After': '2' }, json: { code: 'MONITOR_RATE_LIMITED' } })
        : route.fulfill({ json: accepted }));
      try {
        await openMonitor(page, 'all');
        await page.getByRole('button', { name: 'Start Monitoring', exact: true }).click();
        await page.getByText('Helius rate limit. Retrying in 2 seconds.').waitFor();
        await page.waitForTimeout(800);
        assert.equal(state.requests, 1, 'Cooldown prevents immediate retries');
        await page.waitForFunction(() => document.body.innerText.includes('Stop Monitoring'), null);
        await page.waitForTimeout(1700);
        assert.equal(state.requests, 2, 'Cooldown retries after Retry-After');
        await page.getByRole('button', { name: 'Stop Monitoring', exact: true }).click();
        assert.deepEqual(state.errors, []);
        console.log('PASS transient cooldown', width, theme); passed++;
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
