import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({channel: 'chrome', headless: true});
try {
  const page = await browser.newPage({reducedMotion: 'reduce'});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const minute = Math.floor(Date.now() / 60000) * 60000;
  await page.clock.install({time: minute});
  await page.clock.pauseAt(minute + 1000);
  let items = [];
  let requests = 0;
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/stock-activity') {
      requests++;
      return route.fulfill({status: items ? 200 : 503, json: {items}});
    }
    if (path === '/api/auth/session') return route.fulfill({json: {}});
    return route.fulfill({status: 503, json: {}});
  });
  const url = process.argv[2] || 'http://localhost:3000';
  async function home(muted = false) {
    const hydrated = page.waitForResponse('**/api/markets');
    await page.goto(url, {waitUntil: 'domcontentloaded', timeout: 90000});
    await hydrated;
    const response = muted ? null : page.waitForResponse('**/api/stock-activity');
    await page.clock.fastForward(1700);
    if (response) await (await response).finished();
  }
  const toast = page.locator('[data-leaving][data-action]');
  async function poll() {
    const response = page.waitForResponse('**/api/stock-activity');
    await page.clock.fastForward(61000);
    await (await response).finished();
  }
  async function preview(name) {
    if (!process.env.ACTIVITY_PREVIEW) return;
    await toast.screenshot({
      path: process.env.ACTIVITY_PREVIEW + name + '.png',
      style: 'nextjs-portal { display: none !important; }',
    });
  }
  async function disappear(motion = false) {
    if (motion) assert.match(await toast.evaluate(el => getComputedStyle(el).animationName), /enter/);
    await page.clock.fastForward(5700);
    await page.locator('[data-leaving=true]').waitFor({state: 'attached'});
    if (motion) assert.match(await toast.evaluate(el => getComputedStyle(el).animationName), /exit/);
    await page.clock.fastForward(300);
    await toast.waitFor({state: 'detached'});
  }
  await home();
  assert.equal(await toast.count(), 0, 'empty initial response must stay silent');
  await page.clock.fastForward(16000);
  assert.equal(await toast.count(), 0, 'no fallback rotation');
  items = null;
  await poll();
  assert.equal(await toast.count(), 0, 'failed first poll must stay silent');
  items = [{action: 'buy', minute: minute - 600000, symbols: ['OLD']}];
  await poll();
  assert.equal(await toast.count(), 0, 'historical activity must not be replayed');

  const current = await page.evaluate(() => Math.floor(Date.now() / 60000) * 60000);
  items = [
    {action: 'checkout', minute: current, symbols: ['META', 'AMD', 'V', 'INTC']},
    {action: 'watch', minute: current - 60000, symbols: ['AMD']},
    ...items,
  ];
  await poll();
  await toast.getByText('Portfolio buy on Solana').waitFor();
  assert.doesNotMatch(await toast.innerText(), /@|Demo|Sample activity/);
  assert.match(await toast.innerText(), /Community activity/);
  assert.equal(await toast.evaluate(el => getComputedStyle(el).animationName), 'none');
  assert.equal(await toast.locator('time').count(), 1);
  assert.equal(await toast.locator('b').count(), 3);
  assert.equal(await toast.getByText('+1').count(), 1);
  assert.equal(await toast.count(), 1);
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({width, height: 900});
    assert(await toast.evaluate(el => {
      const rect = el.getBoundingClientRect();
      return getComputedStyle(el).position === 'fixed' && el.scrollWidth <= el.clientWidth &&
        rect.left > 0 && rect.right <= innerWidth && rect.bottom < innerHeight && rect.bottom > innerHeight - 60;
    }));
    await preview(width);
  }
  await disappear();
  await page.emulateMedia({reducedMotion: 'no-preference'});
  await page.clock.fastForward(8000);
  await toast.getByText('Added to watchlist').waitFor();
  await disappear(true);
  await page.emulateMedia({reducedMotion: 'reduce'});

  await page.clock.fastForward(8000);
  assert.equal(await toast.count(), 0, 'no more recent activity');
  await poll();
  assert.equal(await toast.count(), 0, 'already displayed event must not replay');
  await home();
  assert.equal(await toast.count(), 0, 'reload must not replay the same events');
  items = null;
  await poll();
  assert.equal(await toast.count(), 0, 'failed poll must stay silent');
  items = [];
  await home();
  assert.equal(await toast.count(), 0, 'empty feed after reload must stay silent');
  const next = await page.evaluate(() => Math.floor(Date.now() / 60000) * 60000);
  items = [{action: 'sell', minute: next, symbols: ['AAPL']}];
  await poll();
  await toast.getByText('Sold from paper portfolio').waitFor();
  await toast.getByRole('button').focus();
  await page.clock.fastForward(7000);
  assert.equal(await toast.getAttribute('data-leaving'), 'false');
  await page.keyboard.press('Enter');
  await toast.waitFor({state: 'detached'});
  const beforeMute = requests;
  await home(true);
  await page.clock.fastForward(61000);
  assert.equal(requests, beforeMute);
  assert.equal(await toast.count(), 0);
  assert.deepEqual(errors, []);
  console.log('Verified 320–1440 px, empty and stale feeds, new activity, auto-dismiss, deduplication, failures, reload, focus and mute.');
} finally {
  await browser.close();
}
