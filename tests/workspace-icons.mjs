import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({
    baseURL: process.env.TM_URL || 'http://localhost:3187',
    reducedMotion: 'no-preference',
  });
  await page.route('**/api/**', route => route.fulfill({ status: 503, json: {} }));
  await page.goto('/');
  const icons = page.locator('.ws-tile > i[aria-hidden=true]');
  await icons.first().waitFor();
  assert.equal(await icons.count(), 6);
  await page.evaluate(async () => {
    const sprite = new Image();
    sprite.src = '/workspace.webp';
    await sprite.decode();
  });

  for (const [width, theme] of [[1280, 'orange'], [390, 'default']]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(theme => document.documentElement.dataset.theme = theme, theme);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    for (const icon of await icons.all()) {
      const name = await icon.getAttribute('data-sprite');
      await icon.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
      const seek = time => icon.evaluate((node, time) => {
        for (const animation of node.getAnimations({ subtree: true })) {
          animation.pause();
          animation.currentTime = time;
        }
      }, time);
      await seek(0);
      const first = await icon.screenshot();
      if (name === 'PresentationChartLine') {
        const waves = [];
        for (const time of [0, 550, 1050, 1750, 2500, 3000, 3500, 4550]) {
          await seek(time);
          const { arrow, bars } = await icon.evaluate(node => ({
            arrow: getComputedStyle(node, '::after').transform,
            bars: [...node.children].map(bar =>
              new DOMMatrix(getComputedStyle(bar).transform).m22 > .9 ? 1 : 0).join(''),
          }));
          assert.equal(arrow, 'none', 'Dashboard arrow stays still');
          waves.push(bars);
        }
        assert.deepEqual(waves, ['000', '100', '110', '111', '011', '001', '000', '100']);
      }
      if (name === 'Briefcase') {
        const counts = [];
        for (const time of [0, 900, 2000, 3500, 4600, 5700]) {
          await seek(time);
          counts.push(await icon.evaluate(node =>
            [...node.children].filter(card => getComputedStyle(card).opacity === '1').length));
        }
        assert.deepEqual(counts, [0, 1, 2, 1, 0, 1], 'Wallet fills, empties and repeats');
      }
      await seek(['bell', 'Briefcase'].includes(name) ? 900 : 1750);
      const next = await icon.screenshot();
      assert.ok(!first.equals(next), `${name} should move at ${width}px`);
    }
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const icon of await icons.all()) {
      assert.equal(await icon.evaluate(node => node.getAnimations({ subtree: true }).length), 0);
      assert.equal(await icon.evaluate(node => getComputedStyle(node).backgroundSize), '300% 200%');
    }
    console.log(`${width}px ${theme}: all six icons animate and respect reduced motion`);
  }
} finally {
  await browser.close();
}
