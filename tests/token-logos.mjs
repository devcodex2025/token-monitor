import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const width of [1440, 390, 344]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 }, reducedMotion: 'reduce' });
    await page.route('**/api/**', route => {
      const path = new URL(route.request().url()).pathname;
      const json = path === '/api/markets' ? ['BTC', 'ETH', 'SOL'].map((symbol, i) => ({
        symbol, id: ['bitcoin', 'ethereum', 'solana'][i], name: symbol,
        image: 'https://example.invalid/missing-logo.png',
        volume: [33e9, 11e9, 3e9][i], price: [49199, 1583, 59.39][i],
        change: 1.37, points: [1, 2, 3], updated: new Date().toISOString(),
      })) : path === '/api/stocks' ? { data: [] } : path === '/api/analytics/discovery' ? {
        meta: { scannedPools: 0, passedCount: 0, generatedAt: Date.now() },
      } : path === '/api/auth/session' ? null : {};
      return route.fulfill({ json });
    });
    await page.route('https://example.invalid/**', route => route.abort());
    await page.goto(process.env.TEST_BASE_URL || 'http://localhost:3187/', { timeout: 90000 });
    const volume = page.locator('.pulse-volume');
    const allocation = page.locator('.tour-allocation');
    for (const block of [volume, allocation]) {
      await block.scrollIntoViewIfNeeded();
      await page.waitForFunction(selector => {
        const images = [...document.querySelectorAll(selector + ' img')];
        return images.length === 3 && images.every(img => img.complete && img.naturalWidth > 0);
      }, block === volume ? '.pulse-volume' : '.tour-allocation');
      assert.equal(await block.locator('img').count(), 3);
      const bounds = await block.boundingBox();
      assert(bounds.x >= 0 && bounds.x + bounds.width <= width, 'Card fits viewport');
    }
    assert.deepEqual(await volume.locator('.pulse-asset').allTextContents(), ['BTC', 'ETH', 'SOL']);
    assert.deepEqual(await allocation.locator('.tour-asset b').allTextContents(), ['JUP', 'BONK', 'WIF']);
    assert.deepEqual(await allocation.locator('.tour-asset > span').allTextContents(), ['50%', '30%', '20%']);
    assert.equal(await volume.locator('.pulse-asset i').count(), 3, 'Chart color keys remain');
    for (const row of await page.locator('.pulse-volume > a, .tour-asset').all()) {
      assert(await row.evaluate(el => el.scrollWidth <= el.clientWidth), 'Token row does not overflow');
    }
    const sample = await page.getByRole('link', { name: 'Generate sample JSON' }).getAttribute('href');
    const rows = JSON.parse(decodeURIComponent(sample.split(',').slice(1).join(',')));
    assert(rows.every(row => Object.keys(row).sort().join(',') === 'mint,weight'), 'Logos do not leak into portfolio JSON');
    if (width === 390) {
      await allocation.screenshot({ path: 'outputs/token-logos-allocation.png' });
      await volume.screenshot({ path: 'outputs/token-logos-volume.png' });
    }
    await page.getByRole('button', { name: 'Search Token Monitor', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Search Token Monitor' });
    await page.waitForFunction(() => {
      const images = [...document.querySelectorAll('dialog[open] .sample-mints img')];
      return images.length === 3 && images.every(img => img.complete && img.naturalWidth > 0);
    });
    assert.deepEqual(await dialog.locator('.sample-option strong').allTextContents(), ['BONK ↗', 'WIF ↗', 'TMR ↗']);
    for (const card of await dialog.locator('.sample-option').all()) {
      assert(await card.evaluate(el => el.scrollWidth <= el.clientWidth), 'Sample card fits');
      assert(await card.locator('img').isVisible(), 'Sample logo visible');
    }
    if (width === 390) await dialog.screenshot({ path: 'outputs/token-logos-search.png' });
    await dialog.getByRole('button', { name: 'View recent WIF trades' }).focus();
    await page.keyboard.press('Enter');
    await page.waitForURL('**/monitor?sample=WIF');
    console.log(`PASS ${width}px: six loaded logos, remote-image fallback, chart keys, row fit, sample JSON`);
    console.log(`PASS ${width}px: three visible search logos, sample card fit, keyboard navigation to WIF trades`);
    await page.close();
  }
} finally {
  await browser.close();
}
