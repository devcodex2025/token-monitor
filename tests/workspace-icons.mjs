import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import sharp from 'sharp';

// The gap above the lowered middle bar should contain only the tile background.
async function checkChartGap(frame) {
  const image = sharp(frame);
  const { width, height } = await image.metadata();
  const gap = await image.extract({
    left: Math.round(width * .47), top: Math.round(height * .46),
    width: Math.round(width * .07), height: Math.round(height * .1),
  }).greyscale().raw().toBuffer();
  assert.ok(Math.max(...gap) - Math.min(...gap) < 20, 'Unexpected stripe under the Dashboard arrow');
}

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
      if (name === 'bell') {
        const echo = icon.locator('.ws-echo');
        assert.ok(await echo.isVisible());
        const sample = async time => {
          await seek(time);
          return echo.locator('path').evaluateAll(paths => paths.map(path => {
            const style = getComputedStyle(path);
            return { size: new DOMMatrix(style.transform).m11, opacity: Number(style.opacity) };
          }));
        };
        // The waves continue even while the bell is resting.
        const start = await sample(2400);
        const moving = await sample(3000);
        assert.equal(moving.length, 2);
        assert.ok(moving.every((wave, i) => wave.size > start[i].size));
        assert.ok(moving[0].opacity > start[0].opacity && moving[1].opacity < start[1].opacity);
        assert.deepEqual(await sample(4800), start, 'Bell waves repeat');
      }
      if (name === 'star') {
        const orbit = icon.locator('.ws-orbit');
        assert.ok(await orbit.isVisible());
        const sample = async time => {
          await seek(time);
          return orbit.evaluate(svg => ({
            offsets: [...svg.querySelectorAll('[stroke-dasharray]')].map(el =>
              parseFloat(getComputedStyle(el).strokeDashoffset)),
            sparks: [...svg.querySelectorAll('path')].map(el => Number(getComputedStyle(el).opacity)),
          }));
        };
        const start = await sample(0);
        const moving = await sample(1200);
        assert.equal(moving.offsets.length, 2);
        assert.ok(moving.offsets.every((value, i) => value > start.offsets[i]));
        assert.equal(moving.offsets[0], moving.offsets[1], 'Dots stay aligned with their trails');
        assert.ok(moving.sparks[0] > start.sparks[0] && moving.sparks[1] < start.sparks[1]);
        assert.deepEqual(await sample(7200), start, 'Orbit and twinkles loop together');
      }
      if (name === 'PresentationChartLine') {
        await checkChartGap(first);
        await seek(420);
        await checkChartGap(await icon.screenshot());
        const waves = [];
        const arrowY = [];
        for (const time of [0, 550, 1050, 1750, 2500, 3000, 3500, 4550]) {
          await seek(time);
          const { arrow, bars } = await icon.evaluate(node => ({
            arrow: new DOMMatrix(getComputedStyle(node, '::after').transform).m42,
            bars: [...node.children].map(bar =>
              new DOMMatrix(getComputedStyle(bar).transform).m22 > .9 ? 1 : 0).join(''),
          }));
          arrowY.push(arrow);
          waves.push(bars);
        }
        assert.deepEqual(waves, ['000', '100', '110', '111', '011', '001', '000', '100']);
        for (let i = 1; i <= 3; i++) {
          assert.ok(arrowY[i] < arrowY[i - 1], 'Arrow rises with the bars');
          assert.ok(arrowY[i + 3] > arrowY[i + 2], 'Arrow falls with the bars');
        }
        assert.equal(arrowY[7], arrowY[1], 'Arrow repeats in sync with the next wave');
      }
      if (name === 'Briefcase') {
        const lifts = [];
        for (let time = 0; time <= 4500; time += 300) {
          await seek(time);
          const cards = await icon.evaluate(node => {
            const wallet = node.getBoundingClientRect();
            const rim = wallet.top + wallet.height * .36;
            return [...node.children].map(card => {
              const style = getComputedStyle(card);
              const rect = card.getBoundingClientRect();
              return {
                visible: style.opacity === '1' && rect.top > wallet.top && rect.top < rim && rect.bottom > rim,
                raised: new DOMMatrix(style.transform).m42 < -1,
              };
            });
          });
          assert.ok(cards.every(card => card.visible), 'Both cards stay visible and inside the wallet');
          if (time % 900 === 0) lifts.push(cards.map(card => Number(card.raised)).join(''));
        }
        assert.deepEqual(lifts, ['00', '10', '00', '01', '00', '10']);
      }
      await seek(['bell', 'Briefcase'].includes(name) ? 900 : 1750);
      const next = await icon.screenshot();
      assert.ok(!first.equals(next), `${name} should move at ${width}px`);
    }
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.ok(await icons.locator('.ws-orbit').isHidden());
    assert.ok(await icons.locator('.ws-echo').isHidden());
    for (const icon of await icons.all()) {
      assert.equal(await icon.evaluate(node => node.getAnimations({ subtree: true }).length), 0);
      assert.equal(await icon.evaluate(node => getComputedStyle(node).backgroundSize), '300% 200%');
    }
    console.log(`${width}px ${theme}: all six icons animate and respect reduced motion`);
  }
} finally {
  await browser.close();
}
