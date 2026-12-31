import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  await page.clock.install();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const minute = Math.floor(Date.now() / 60000) * 60000;
  let items = [
    { action: 'buy', minute, symbols: ['AAPL', 'AMD', 'MSFT', 'NVDA', 'TSLA', 'V'] },
    { action: 'checkout', minute: minute - 420000, symbols: ['META', 'NVDA'] },
    { action: 'watch', minute: minute - 1200000, symbols: ['TSLA'] },
    { action: 'sell', minute: minute - 3600000, symbols: ['AMD'] },
  ];
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/stock-activity') return route.fulfill({ status: items ? 200 : 503, json: {items} });
    if (path === '/api/auth/session') return route.fulfill({ json: {} });
    return route.fulfill({status: 503, json: {}});
  });
  await page.goto(process.argv[2] || 'http://localhost:3000', { waitUntil: 'domcontentloaded', timeout: 90000 });
  const feed = page.getByRole('region', {name:'Community activity'});
  const rows = feed.getByRole('listitem');
  await feed.getByText('Portfolio buy on Solana').waitFor();
  assert.equal(await rows.count(), 3);
  assert.equal(await rows.first().locator('b').count(), 4);
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await feed.scrollIntoViewIfNeeded();
    assert(await feed.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth));
    if (process.env.ACTIVITY_PREVIEW) await feed.screenshot({ path: process.env.ACTIVITY_PREVIEW + width + '.png' });
  }
  await feed.getByText('+2 more').click();
  assert.equal(await rows.first().locator('b').count(), 6);
  await feed.getByText('Show more').click();
  assert.equal(await rows.count(), 4);
  items = [{ action: 'sell', minute: minute + 60000, symbols: ['INTC'] }, ...items];
  await page.clock.fastForward(61000);
  await rows.first().getByText('INTC').waitFor();
  const refresh = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  items = null;
  await refresh();
  await feed.getByText(/Updates paused/).waitFor();
  assert.equal(await rows.count(), 5);
  items = [];
  await refresh();
  await feed.getByText(/No recent stock activity/).waitFor();
  assert.equal(await rows.count(), 0);
  assert.deepEqual(errors, []);
  console.log('Verified 1440/768/390/320px, both expansions, automatic refresh, stale data and empty state on Home.');
} finally {
  await browser.close();
}
