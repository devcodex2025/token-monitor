import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

export async function verifyRadarBrowser(origin, path, addresses) {
  const browser = await chromium.launch({ executablePath:process.env.TEST_CHROME_PATH, headless:true });
  try {
    for (const [width, theme] of [390,1365].flatMap(size => ['standard','orange'].map(value => [size,value]))) {
      const page = await browser.newPage({ viewport:{ width, height:900 }, permissions:['clipboard-read','clipboard-write'] });
      await page.addInitScript(value => localStorage.setItem('tm-theme', value), theme);
      page.setDefaultTimeout(12000);
      const errors = [];
      page.on('pageerror', error => { console.error(page.url(), error.message.slice(0,35)); errors.push(error.message); });
      await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        const p = url.pathname;
        if (p === '/api/auth/session') return route.fulfill({ json:{ user:{ id:'tester', name:'Test' }, expires:'2099-01-01' } });
        if (p === '/api/smart-money/follows') return route.fulfill({ json:{ addresses } });
        if (p.startsWith('/api/') && !['/api/cg/early-radar','/api/analytics/discovery','/api/v1/analytics/discovery',
          '/api/smart-money/wallets','/api/smart-money/overlaps','/api/reports'].includes(p)) {
          return route.fulfill({ status:503, json:{ error:'Unavailable in isolated test' } });
        }
        return route.continue();
      });
      const open = async url => {
        const response = await page.goto(origin + url, { waitUntil:'domcontentloaded' });
        assert.equal(response.status(),200);
      };
      const check = async name => {
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        assert.ok(overflow <= 1, name + ' overflow ' + overflow);
        assert.deepEqual(errors,[],name);
        if (process.env.TEST_CAPTURE_DIR) await page.screenshot({ path:process.env.TEST_CAPTURE_DIR + '/' + name + '-' + width + '-' + theme + '.png' });
        console.log('Chrome', width, theme, name);
      };
      const visible = text => page.getByText(text,{ exact:false }).first().waitFor();
      const click = name => page.getByRole('button',{ name }).first().click();
      await open('/early-radar');
      await page.locator(`html[data-theme="${theme}"]`).waitFor({ state:'attached' });
      await visible('Scan snapshot & holdings');
      await visible('TEST2 · 3/4');
      await click(/Strict Signals/);
      await visible('Incomplete checks');
      await check('radar');
      await open('/reports');
      await visible('Watch Closely · 3/4');
      await click(/expanded/i);
      await page.waitForFunction(() => document.querySelectorAll('article').length === 2);
      assert.equal(await page.getByText(/Strict · 4\/4/).count(),0);
      await check('reports');
      await click(/strict/i);
      await visible('Strict · 4/4');
      await open(path);
      await visible('Pool observation');
      await visible('+25.00%');
      await click('Copy link');
      await visible('Link copied');
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()),origin + path);
      await check('detail');
      await open('/analytics/discovery');
      await visible('TEST1');
      await page.getByText('Embed discovery widget').click();
      await click(/orange/i);
      await page.frameLocator('iframe[title="Discovery preview"]').locator('html[data-theme="orange"] li').first().waitFor();
      await click('Copy code');
      await visible('Copied');
      assert.match(await page.evaluate(() => navigator.clipboard.readText()),/embed\/discovery\?theme=orange/);
      await check('builder');
      await open('/embed/discovery?theme=default');
      await visible('TEST2');
      await visible('partial');
      await check('embed');
      await open('/smart-money');
      await click(/Compare followed wallets \(2\)/);
      await visible('2 wallets ·');
      await check('overlap');
      await page.getByRole('group',{ name:'Activity period' }).getByText('24h').click();
      await visible('Shared purchases · 24h');
      await page.getByText('2 wallets ·').waitFor({ state:'hidden' });
      await page.route('**/api/v1/analytics/discovery', route => route.fulfill({
        status:429, json:{ error:'Provider rate limit reached' },
      }));
      await open('/embed/discovery');
      await visible('Provider rate limit reached');
      assert.equal(await page.locator('main li').count(),0);
      await page.route('**/api/reports?*', route => route.fulfill({ status:503, json:{ error:'Unavailable' } }));
      await open('/reports');
      await visible('Signal history storage unavailable');
      assert.equal(await page.locator('article').count(),0);
      await check('unavailable');
      await page.close();
    }
  } finally { await browser.close(); }
}
