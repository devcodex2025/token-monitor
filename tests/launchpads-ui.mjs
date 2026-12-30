import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ baseURL: process.env.TM_URL || 'http://localhost:3187' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const panel = page.getByRole('tabpanel');
  const tabs = page.getByRole('tablist', { name: 'Pool sample' });
  async function checkSample(key) {
    const tab = tabs.locator('#sample-' + key);
    await tabs.locator('#sample-' + key + '[aria-selected=true]').waitFor();
    assert.equal(await panel.getAttribute('aria-labelledby'), await tab.getAttribute('id'));
    assert.equal(new URL(page.url()).searchParams.get('sample') ?? 'both', key);
    assert.equal(await tabs.locator('[aria-selected=true]').count(), 1);
    await panel.locator('footer').waitFor();
    const notes = await panel.innerText();
    for (const source of ['new', 'trending']) {
      assert.equal(notes.includes(source + ' pools fetched') || notes.includes('load ' + source + ' pools'),
        key === 'both' || source === key);
    }
  }
  await page.goto('/analytics/launchpads');
  await checkSample('both');
  await tabs.getByRole('tab', { name: 'New' }).click();
  await checkSample('new');
  await tabs.getByRole('tab', { name: 'New' }).press('ArrowRight');
  await checkSample('trending');
  await page.goBack();
  await checkSample('new');
  await page.setViewportSize({ width: 320, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await tabs.getByRole('tab', { name: 'New' }).press('Home');
  await checkSample('both');
  assert.ok(await tabs.evaluate(el => el.scrollWidth <= el.clientWidth));
  const venue = panel.locator('details').first();
  const summary = venue.locator('summary');
  const table = venue.locator('table');
  await table.waitFor();
  assert.ok(await table.locator('tbody tr').count() > 0);
  assert.ok(await table.locator('a[href*="geckoterminal.com/solana/pools/"]').count() > 0);
  assert.ok(await table.locator('a[href^="/analytics/lifecycle?mint="]').count() > 0);
  for (const width of [320, 390, 768, 1140, 1366]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(theme => document.documentElement.dataset.theme = theme, width % 3 ? 'default' : 'orange');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'overflow at ' + width);
    assert.ok(await table.evaluate(el => el.scrollWidth <= el.clientWidth), 'table overflow at ' + width);
    const row = table.locator('tbody tr').first();
    const pair = await row.locator('td a').first().boundingBox();
    const link = await row.locator('td:last-child a').boundingBox();
    assert.ok(pair && link && pair.x + pair.width <= link.x, 'pair overlaps history at ' + width);
  }
  await summary.click();
  await table.waitFor({ state: 'hidden' });
  await summary.click();
  await table.waitFor();
  const meter = table.getByRole('progressbar').first();
  if (await meter.count()) {
    assert.equal(await meter.evaluate(el => getComputedStyle(el.firstElementChild ?? el).animationName), 'none');
  }
  assert.deepEqual(errors, []);
  console.log('Launchpads tabs, keyboard, history, venue, pool links and responsive layout passed');
} finally {
  await browser.close();
}
