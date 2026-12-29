import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const browser = await chromium.launch({channel:'chrome'});
const errors = [];
try {
  for (const mode of ['particles','reduced','no-webgl']) {
    const mobile = mode === 'reduced';
    const page = await browser.newPage({
      hasTouch: mobile, viewport: {width: mobile ? 390 : 1440, height: 920},
      reducedMotion: mobile ? 'reduce' : 'no-preference',
    });
    await page.addInitScript(disable => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(type,...args) {
        if (disable && type === 'webgl2') return null;
        return original.call(this,type,...args);
      };
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function(...args) {
        draw.apply(this,args);
        const c = this.canvas;
        if (!window.particlesPainted && c.closest('[data-slot="particle-reveal"]')) {
          window.particlesPainted = this.getImageData(0,0,c.width,c.height).data.some((v,i) => i%4 === 3 && v > 10);
        }
      };
    }, mode === 'no-webgl');
    page.on('pageerror', e => errors.push(e.message));
    if (mobile) await page.addInitScript(() => localStorage.setItem('tm-theme','orange'));
    const symbols = ['BTC','ETH','SOL'];
    await page.route('**/api/**', route => {
      const path = new URL(route.request().url()).pathname;
      const json = path === '/api/markets' ? symbols.map((symbol,i) => ({
        symbol, name:symbol, id:symbol.toLowerCase(), volume:[31e9,18e9,2e9][i],
        price:12, change:1, points:[1,2], updated:new Date().toISOString()
      })) : path === '/api/stocks' ? {data:[]} : path === '/api/analytics/discovery' ? {meta:{generatedAt:Date.now()}} : {};
      return route.fulfill({json});
    });
    await page.goto('http://localhost:3187/',{timeout:90000});
    const ring = page.locator('.pulse-ring');
    await ring.waitFor();
    await ring.evaluate(el => el.scrollIntoView({block:'center'}));
    if (mode === 'particles') {
      await page.waitForFunction(() => window.particlesPainted, null, {timeout:5000});
    }
    await page.waitForFunction(() => [...document.querySelectorAll('.pulse-ring path:not([role])')]
      .filter(p => p.getTotalLength() > 45).length >= 3, null, {timeout:5000});
    if (mode !== 'particles') assert(!await page.evaluate(() => window.particlesPainted));
    console.log('PASS', mode);
    const center = ring.locator('.pulse-total');
    const check = async (value, label) => assert.equal(await center.textContent(), '$'+value+'B'+label);
    await check(51,'Total');
    for (const [i,symbol] of symbols.entries()) {
      const sector = ring.getByRole('button',{name:new RegExp('^'+symbol)});
      const {x,y} = await sector.evaluate(path => {
        for (let a=0;a<6.29;a+=.02) {
          const p = new DOMPoint(62*Math.cos(a),62*Math.sin(a));
          if (path.isPointInFill(p) && path.isPointInFill(new DOMPoint(p.x-3,p.y)) &&
              path.isPointInFill(new DOMPoint(p.x+3,p.y))) {
            const {x,y} = p.matrixTransform(path.getScreenCTM());
            return {x,y};
          }
        }
        throw Error('No hit area');
      });
      if (mobile) await page.touchscreen.tap(x,y);
      else {
        await page.mouse.move(x,y);
        const tip = ring.getByRole('tooltip');
        await tip.waitFor({timeout:3000});
        assert.match(await tip.innerText(),new RegExp(symbol+' · 24h volume'));
        assert.equal(await tip.locator('b').innerText(), '$'+[31,18,2][i]+',000,000,000.00');
        if (i > 0) await check([31,18][i-1],symbols[i-1]);
        await page.mouse.click(x,y);
      }
      await page.mouse.move(0,0);
      await ring.getByRole('tooltip').waitFor({state:'hidden',timeout:3000});
      await check([31,18,2][i],symbol);
      assert.equal(await sector.getAttribute('aria-pressed'),'true');
    }
    await center.click();
    await check(51,'Total');
    const first = ring.getByRole('button',{name:/^BTC/});
    await center.focus();
    await page.keyboard.press('Tab');
    await first.focus();
    await ring.getByRole('tooltip').waitFor({timeout:3000});
    await first.press('Escape');
    await ring.getByRole('tooltip').waitFor({state:'hidden',timeout:3000});
    await first.press('Enter');
    await check(31,'BTC');
    await first.press('Space');
    await check(51,'Total');
    await page.close();
    console.log('PASS',mobile ? 'touch / orange' : 'click / green','+ keyboard + total');
  }
  assert.deepEqual(errors,[]);
} finally {await browser.close()}
