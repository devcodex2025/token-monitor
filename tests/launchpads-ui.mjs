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
  assert.deepEqual(errors, []);
  console.log('Launchpads sample tabs, keyboard, history and mobile width passed');
} finally {
  await browser.close();
}
