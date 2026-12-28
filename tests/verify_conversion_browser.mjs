import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { chromium } from 'playwright-core';

const stage = resolve(process.env.TEST_BUILD_ROOT);
const origin = 'http://127.0.0.1:3174'; // Route fulfillment only; no HTTP listener.
const reference = 'e431c001-1127-4cc7-8000-202612270001';
const signature = '2'.repeat(88);
const html = readFileSync(resolve(stage, '.next/server/app/pricing.html'), 'utf8');
const browser = await chromium.launch({ executablePath: process.env.TEST_CHROME_PATH, headless: true });
let passed = 0;
try {
  for (const width of [390, 1365]) for (const theme of ['standard', 'orange']) {
    for (const mode of ['paid', 'pending', 'failed', 'dnt', 'gpc', 'private-path', 'signin']) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      try {
        const page = await context.newPage();
        page.setDefaultTimeout(12000);
        const errors = [];
        let verified = 0;
        page.on('pageerror', error => errors.push(error.message));
        await page.addInitScript(({ mode, theme, reference, signature }) => {
          window.__gaCalls = [];
          window.gtag = (...args) => window.__gaCalls.push(args);
          localStorage.setItem('tm-theme', theme);
          if (mode !== 'signin') localStorage.setItem('tmr-order-conversion-test-user', JSON.stringify({ reference, signature }));
          if (mode === 'dnt') Object.defineProperty(navigator, 'doNotTrack', { get: () => '1' });
          if (mode === 'gpc') Object.defineProperty(navigator, 'globalPrivacyControl', { get: () => true });
        }, { mode, theme, reference, signature });
        await context.route('**/*', route => {
          const url = new URL(route.request().url());
          if (url.origin !== origin) return route.abort();
          if (url.pathname === '/api/auth/session') return route.fulfill({ json: mode === 'signin' ? null : { user: { id: 'conversion-test-user', name: 'Fixture' }, expires: '2099-01-01' } });
          if (url.pathname === '/api/auth/providers') return route.fulfill({ json: { google: { id: 'google', name: 'Google', type: 'oauth', signinUrl: origin + '/api/auth/signin/google', callbackUrl: origin + '/api/auth/callback/google' } } });
          if (url.pathname === '/api/auth/csrf') return route.fulfill({ json: { csrfToken: 'fixture' } });
          if (url.pathname === '/api/auth/signin/google') return route.fulfill({ json: { url: origin + '/pricing' } });
          if (url.pathname === '/api/billing') {
            if (route.request().method() === 'GET') return route.fulfill({ json: { enabled: true, recipient: 'fixture-recipient', account: { plan: 'free', until: null } } });
            assert.deepEqual(route.request().postDataJSON(), { action: 'verify', reference, signature }, 'Only synthetic verification, never prepare/send funds');
            verified++;
            return route.fulfill({ status: mode === 'pending' ? 202 : 200, json: { account: mode === 'pending' ? null : mode === 'failed' ? { failed: true } : { plan: 'standard', source: 'payment', until: Date.now() + 86400000 } } });
          }
          if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 503, json: { error: 'Isolated fixture' } });
          if (url.pathname === '/pricing' && route.request().isNavigationRequest()) return route.fulfill({ contentType: 'text/html', body: html });
          const base = url.pathname.startsWith('/_next/static/') ? resolve(stage, '.next') : resolve(stage, 'public');
          const relative = url.pathname.startsWith('/_next/static/') ? '.' + url.pathname.slice('/_next'.length) : '.' + url.pathname;
          const file = resolve(base, relative);
          if (file.startsWith(base + sep) && existsSync(file) && statSync(file).isFile()) {
            const contentType = file.endsWith('.js') ? 'application/javascript' : file.endsWith('.css') ? 'text/css' : undefined;
            return route.fulfill({ body: readFileSync(file), contentType });
          }
          return route.abort();
        });
        assert.equal((await page.goto(origin + '/pricing?never_send=query', { waitUntil: 'domcontentloaded' })).status(), 200);
        await page.locator(`html[data-theme="${theme}"]`).waitFor({ state: 'attached' });
        if (mode === 'signin') {
          await page.getByRole('button', { name: 'Sign in to upgrade', exact: true }).first().click();
          const google = page.getByRole('button', { name: 'Continue with Google', exact: false });
          await google.waitFor();
          await page.waitForFunction(() => ![...document.querySelectorAll('button')].find(b => b.textContent.includes('Continue with Google'))?.disabled);
          const event = page.waitForResponse(r => new URL(r.url()).pathname === '/api/auth/signin/google');
          const navigation = page.waitForNavigation({ waitUntil: 'domcontentloaded' });
          // Observe the real intent, then return to this isolated page (no OAuth).
          await page.route('**/api/auth/signin/google', async route => {
            const calls = await page.evaluate(() => window.__gaCalls);
            const intents = calls.filter(c => c[0] === 'event' && c[1] === 'sign_in_started');
            assert.equal(intents.length, 1);
            assert.equal(intents[0][2].method, 'google');
            return route.fulfill({ json: { url: origin + '/pricing?mock_signin_return=1' } });
          });
          await google.click();
          await Promise.all([event, navigation]);
          assert.equal(verified, 0);
        } else {
          const check = page.getByRole('button', { name: 'Check payment', exact: true });
          await check.waitFor();
          if (mode === 'private-path') await page.evaluate(() => history.replaceState({}, '', '/account?private=never_send'));
          await check.click();
          const expected = mode === 'pending' ? 'Awaiting finalization.' : mode === 'failed' ? 'The transfer failed on Solana.' : 'Payment verified. Your plan is active.';
          await page.getByRole('status').filter({ hasText: expected }).waitFor();
          const calls = await page.evaluate(() => window.__gaCalls);
          const conversions = calls.filter(c => c[0] === 'event' && c[1] === 'checkout_payment_verified');
          assert.equal(conversions.length, mode === 'paid' ? 1 : 0, mode);
          assert.equal(verified, 1);
          assert.ok(!JSON.stringify(calls).includes(reference));
          assert.ok(!JSON.stringify(calls).includes(signature));
          assert.ok(!JSON.stringify(calls).includes('never_send'));
        }
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth <= 1));
        assert.deepEqual(errors, []);
        console.log('PASS conversion', width, theme, mode);
        passed++;
      } finally { await context.close(); }
    }
  }
  console.log(`Verified ${passed} conversion privacy/payment browser scenarios`);
} finally { await browser.close(); }
