import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

// External fixture: anonymous deployed HTML/static bodies plus the sanitized
// public directory/activity response recorded by the authorized preview probe.
const fixture = JSON.parse(readFileSync(process.env.TEST_SMART_MONEY_ASSET_FIXTURE, 'utf8').replace(/^\uFEFF/, ''));
assert.equal(fixture.documentPath, '/smart-money');
assert.match(fixture.source, /^[a-f0-9]{40}$/);
assert.ok(!fixture.html.includes('_vercel_share='));
assert.equal(fixture.directory.wallets.length, 20);
assert.deepEqual(fixture.activity.activities, [], 'This probe expects the recorded real empty-activity response');
assert.equal(fixture.activity.walletAddress, fixture.directory.wallets[0].address);
const origin = 'http://127.0.0.1:3174'; // Synthetic origin: no listener is started.
const browser = await chromium.launch({ executablePath: process.env.TEST_CHROME_PATH, headless: true });
let passed = 0;
try {
  for (const width of [390, 1365]) for (const theme of ['standard', 'orange']) {
    for (const mode of ['directory-error', 'activity-429', 'empty-activity', 'fallback-unavailable']) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      try {
        const page = await context.newPage();
        page.setDefaultTimeout(12000);
        const errors = [];
        let activityRequests = 0;
        let fallbackRequests = 0;
        page.on('pageerror', error => errors.push(error.message));
        await page.addInitScript(theme => localStorage.setItem('tm-theme', theme), theme);
        await context.route('**/*', route => {
          const url = new URL(route.request().url());
          if (url.origin !== origin) return route.abort();
          const path = url.pathname;
          if (path === '/api/auth/session') return route.fulfill({ json: null });
          if (path === '/api/smart-money/wallets') return mode === 'directory-error'
            ? route.fulfill({ status: 502, json: { error: 'Unable to verify Smart Money seed candidates' } })
            : route.fulfill({ json: fixture.directory });
          if (/\/wallets\/[^/]+\/activity$/.test(path)) {
            activityRequests++;
            if (mode === 'activity-429') return route.fulfill({ status: 429, json: { error: 'Unable to retrieve wallet activity' } });
            if (mode === 'fallback-unavailable') return route.fulfill({ status: 503, json: { needsApiKey: true, error: 'Helius API key is required' } });
            return route.fulfill({ json: fixture.activity });
          }
          if (path === '/api/cg/wallet-profile') {
            if (route.request().postDataJSON().section === 'trades') fallbackRequests++;
            return route.fulfill({ status: 503, json: { error: 'Provider unavailable in isolated test' } });
          }
          if (path.startsWith('/api/')) return route.fulfill({ status: 503, json: { error: 'Unavailable in isolated test' } });
          if (path === fixture.documentPath && route.request().isNavigationRequest()) return route.fulfill({ contentType: 'text/html', body: fixture.html });
          const asset = fixture.assets[path];
          if (asset && path.startsWith('/_next/static/')) return route.fulfill({ contentType: asset.contentType, body: asset.body });
          return route.abort(); // No local-server or external network fallback.
        });
        assert.equal((await page.goto(origin + fixture.documentPath, { waitUntil: 'domcontentloaded' })).status(), 200);
        await page.locator(`html[data-theme="${theme}"]`).waitFor({ state: 'attached' });
        if (mode === 'directory-error') {
          await page.getByRole('alert').filter({ hasText: 'No unverified candidates are shown' }).waitFor();
          assert.equal(activityRequests, 0);
          assert.equal(await page.getByText('identity is not verified', { exact: false }).count(), 0);
        } else {
          await page.getByText('20 of 20 wallets checked', { exact: false }).waitFor();
          await page.getByText('Helius Solana RPC + Subglow', { exact: false }).waitFor();
          await page.getByText('identity is not verified', { exact: false }).waitFor();
          if (mode === 'empty-activity') {
            await page.getByText('No wallet-owned swaps were decoded in the transactions scanned.', { exact: true }).waitFor();
            await page.getByText(`${fixture.activity.rawTransactions} transactions scanned`, { exact: false }).waitFor();
            assert.equal(await page.getByRole('link', { name: 'View transaction ↗', exact: true }).count(), 0);
          } else {
            const expected = mode === 'activity-429' ? 'Unable to retrieve wallet activity' : 'Wallet swaps are temporarily unavailable.';
            const alert = page.getByRole('alert').filter({ hasText: expected });
            await alert.waitFor();
            assert.equal(await alert.getByRole('button', { name: 'Retry', exact: true }).count(), 1);
            assert.equal(await page.getByText('No wallet-owned swaps were decoded in the transactions scanned.', { exact: true }).count(), 0, 'Failure must not look like successful empty data');
            if (mode === 'fallback-unavailable') assert.equal(fallbackRequests, 1);
          }
          await page.getByText('Reported performance', { exact: false }).click();
          await page.getByText('Subglow / Kolscan', { exact: false }).waitFor();
          assert.ok(await page.getByText('Not reported', { exact: true }).count() >= 3, 'Unavailable metrics are not zero financial returns');
        }
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth <= 1), `${width}/${theme}/${mode}: page overflow`);
        assert.deepEqual(errors, []);
        console.log('PASS Smart Money state', width, theme, mode);
        passed++;
      } finally { await context.close(); }
    }
  }
  console.log(`Verified ${passed} Smart Money responsive provider-state scenarios`);
} finally { await browser.close(); }
