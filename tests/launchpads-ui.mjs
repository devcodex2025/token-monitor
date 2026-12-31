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
  const launches = Number(await panel.locator('dl dd').first().innerText());
  console.log('Combined launchpad pools:', launches);
  assert.ok(launches > 0 && launches <= 500);
  assert.doesNotMatch(await panel.innerText(), /DEXs?|Unclassified|PumpSwap/);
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
  const table = panel.locator('table');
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
  const nav = panel.getByRole('navigation', { name: 'Pagination' });
  const size = panel.getByRole('combobox', { name: 'Rows per page' });
  const next = panel.getByRole('navigation', { name: 'Quick paging' }).getByRole('button', { name: 'Next page' });
  const links = () => table.locator('a[href*="geckoterminal"]').evaluateAll(nodes => nodes.map(n => n.href));
  const first = await links();
  assert.equal(first.length, 25);
  assert.ok(await nav.getByRole('button', { name: 'Previous page' }).isDisabled());
  await next.click();
  assert.ok((await links()).every(link => !first.includes(link)));
  assert.equal(await nav.locator('[aria-current]').innerText(), '2');
  await panel.getByRole('button', { name: 'Refresh', exact: true }).click();
  await panel.getByRole('button', { name: 'Refresh', exact: true }).waitFor();
  assert.equal(await nav.locator('[aria-current]').innerText(), '2');
  await size.selectOption('10');
  assert.equal((await links()).length, 10);
  assert.equal(await nav.locator('[aria-current]').innerText(), '1');
  const last = Math.ceil(Number(await panel.locator('dl dd').first().innerText()) / 10);
  await nav.getByRole('button', { name: 'Page ' + last, exact: true }).click();
  assert.ok(await next.isDisabled());
  await nav.getByRole('button', { name: 'Previous page' }).click();
  const sortBy = panel.getByRole('combobox', { name: 'Sort by' });
  const created = table.getByRole('button', { name: 'Pool created' });
  await created.click();
  assert.equal(await nav.locator('[aria-current]').innerText(), '1');
  const dates = () => table.locator('time').evaluateAll(elements => elements.map(el => el.dateTime));
  assert.deepEqual(await dates(), (await dates()).sort().reverse());
  await created.click();
  assert.deepEqual(await dates(), (await dates()).sort());
  assert.equal(await sortBy.inputValue(), 'created');
  await page.setViewportSize({ width: 390, height: 900 });
  await sortBy.selectOption('graduation');
  await panel.getByRole('button', { name: 'Sort ascending' }).click();
  await page.setViewportSize({ width: 1366, height: 900 });
  assert.equal(await table.locator('th[aria-sort]').innerText(), 'Token graduation');
  const venueSelect = panel.getByRole('combobox', { name: 'Venue', exact: true });
  const liquidity = panel.getByRole('spinbutton', { name: 'Min liquidity' });
  const volume = panel.getByRole('spinbutton', { name: 'Min 24h volume' });
  const age = panel.getByRole('combobox', { name: 'Pool age', exact: true });
  const reset = panel.getByRole('button', { name: 'Reset', exact: true });
  assert.ok(await reset.isDisabled());
  const selectedVenue = await venueSelect.locator('option').evaluateAll(options =>
    options.find(o => o.value === 'Raydium')?.value ?? options.find(o => o.value && !o.text.startsWith('All '))?.value);
  assert.ok(selectedVenue);
  await next.click();
  await venueSelect.selectOption(selectedVenue);
  assert.equal(await nav.locator('[aria-current]').innerText(), '1');
  assert.ok((await table.locator('tbody tr').allInnerTexts()).every(row => row.includes(selectedVenue)));
  await liquidity.fill('1');
  await age.selectOption('24');
  await volume.fill('99999999999999999999');
  await panel.getByText('No pools match these filters').waitFor();
  await panel.getByRole('button', { name: 'Refresh', exact: true }).click();
  await panel.getByRole('button', { name: 'Refresh', exact: true }).waitFor();
  assert.equal(await age.inputValue(), '24');
  assert.equal(await liquidity.inputValue(), '1');
  await panel.getByRole('button', { name: 'Clear filters' }).click();
  assert.ok(await reset.isDisabled());
  await table.waitFor();
  const meter = table.getByRole('progressbar').first();
  if (await meter.count()) {
    assert.equal(await meter.evaluate(el => getComputedStyle(el.firstElementChild ?? el).animationName), 'none');
  }
  await page.getByRole('link', { name: 'Liquidity Pools', exact: true }).click();
  await page.getByRole('heading', { name: 'Liquidity Pools', level: 1 }).waitFor();
  await checkSample('both');
  assert.equal(new URL(page.url()).pathname, '/analytics/liquidity-pools');
  assert.doesNotMatch(await panel.innerText(), /LaunchLab|Pump\.fun|Meteora DBC|graduation|Unclassified/i);
  await venueSelect.selectOption('Raydium');
  assert.ok((await panel.innerText()).includes('24h vol / liquidity'));
  await sortBy.selectOption('turnover');
  assert.ok(await nav.isVisible());
  assert.ok((await table.locator('tbody tr').allInnerTexts()).every(row => row.includes('Raydium')));
  assert.deepEqual(errors, []);
  console.log('Launchpads and liquidity pools: navigation, filters, sorting, pagination, refresh and responsive layout passed');
} finally {
  await browser.close();
}
