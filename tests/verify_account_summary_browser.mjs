import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

// Called only by the disposable-PostgreSQL HTTP fixture. Valuations are synthetic.
export async function verifyAccountSummaryInBrowser(origin, cookies, { width, theme }) {
  assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
  const browser = await chromium.launch({ executablePath: process.env.TEST_CHROME_PATH, headless: true });
  try {
    const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
    await context.addCookies(Array.from(cookies, ([name, value]) => ({ name, value, url: origin })));
    await context.addInitScript(theme => localStorage.setItem('tm-theme', theme), theme);
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      return url.origin === origin ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`${origin}/account`, { waitUntil: 'domcontentloaded' });
    const card = page.locator('article').filter({ has: page.getByRole('heading', { name: 'Tokenized stocks', exact: true }) });
    await card.getByRole('button', { name: 'Holdings allocation', exact: true }).waitFor();
    await card.getByRole('button', { name: 'NVDAx 73.3%', exact: true }).waitFor();
    assert.equal(await card.getByRole('button', { name: 'AAPLx 26.7%', exact: true }).count(), 1);
    assert.equal(await card.locator('svg[width="144"] path:not([fill="transparent"])').count(), 2, 'one donut slice per held stock');
    const nvda = card.getByRole('button', { name: 'NVDAx 73.3%', exact: true });
    await nvda.focus();
    assert.equal(await nvda.getAttribute('aria-pressed'), 'true', 'keyboard focus selects allocation');
    await page.keyboard.press('Space');
    assert.equal(await nvda.getAttribute('aria-pressed'), 'false', 'keyboard activation toggles allocation');
    await card.getByRole('button', { name: 'Cash & positions', exact: true }).click();
    await card.getByRole('button', { name: 'Cash 22.7%', exact: true }).waitFor();
    await card.getByRole('button', { name: 'Positions 77.3%', exact: true }).waitFor();
    await card.getByRole('button', { name: 'Holdings allocation', exact: true }).click();
    const pnl = card.getByRole('region', { name: 'Demo portfolio profit and loss', exact: true });
    await pnl.getByRole('figure', { name: 'Demo portfolio profit and loss in USD', exact: true }).waitFor();
    assert.ok((await pnl.innerText()).includes('+$100.00'));
    await pnl.locator('path[stroke="#6ee7b7"]').waitFor();
    assert.equal(await pnl.locator('path[stroke="#6ee7b7"]').count(), 1, 'positive P&L path');
    assert.equal(await pnl.locator('path[stroke="#f87171"]').count(), 1, 'negative P&L path');
    await pnl.getByRole('button', { name: 'View as table', exact: true }).click();
    assert.equal(await pnl.locator('tbody tr').count(), 3, 'all saved valuations');
    await pnl.getByRole('button', { name: '24h', exact: true }).click();
    assert.equal(await pnl.getByRole('button', { name: '24h', exact: true }).getAttribute('aria-pressed'), 'true');
    await pnl.locator('tbody tr').nth(2).waitFor({ state: 'detached' });
    assert.equal(await pnl.locator('tbody tr').count(), 2, '24h excludes old valuation');
    await pnl.getByRole('button', { name: '7d', exact: true }).click();
    await pnl.locator('tbody tr').nth(2).waitFor({ state: 'visible' });
    assert.equal(await pnl.locator('tbody tr').count(), 3, '7d restores older valuation');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'no page overflow');
    assert.deepEqual(errors, [], 'no client runtime errors');
    console.log(`Account summary passed: ${width}px/${theme}, two holdings slices, keyboard allocation, positive/negative P&L, ranges and data table.`);
  } finally {
    await browser.close();
  }
}
