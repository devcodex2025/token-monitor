// Requires a production build with CoinGecko, Solana RPC and xStocks access.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { chromium } from 'playwright-core';
process.env.NODE_ENV = 'production';
process.env.DATABASE_URL = '';
const { default: next } = await import('next');
const app = next({ dev: false });
await app.prepare();
const server = createServer(app.getRequestHandler());
server.listen(0,'127.0.0.1');
await once(server,'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
process.env.NEXTAUTH_URL = origin;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const routes = [
  ['analytics/lifecycle', 'Inspect intervals'],
  ['analytics/launchpads', 'Unique pools'],
  ['analytics/narratives', 'Activity by narrative'],
  ['analytics/research', 'Pools scanned'],
  ['analytics/events', 'candidates evaluated'],
  ['stocks/analytics', 'Catalog composition'],
  ['analytics/stocks/adoption', 'issuers'],
  ['analytics/stocks/after-hours', 'Traded intervals'],
  ['analytics/stocks/divergence', 'eligible closes'],
  ['analytics/stocks/tradfi-defi', 'eligible closes'],
];
const failures = [];
try {
  for (const width of [390,1365]) {
    const page = await browser.newPage({ viewport: { width, height: 880 } });
    page.setDefaultTimeout(25000);
    page.on('pageerror', err => failures.push([width, page.url(), err.message.slice(0,150)]));
    for (const [route, ready] of routes) {
      if (process.env.STOCK_CHARTS_ONLY === '1' && !/\/(after-hours|divergence|tradfi-defi)$/.test(route)) continue;
      try {
        const res = await page.goto(origin + '/' + route, { waitUntil: 'domcontentloaded', timeout: 50000 });
        assert.equal(res.status(),200);
        const main = page.locator('main');
        await main.getByText(ready, { exact: false }).first().waitFor();
        if (route.endsWith('divergence') || route.endsWith('tradfi-defi')) {
          const box = main.getByRole('textbox', {name:'Reference prices'});
          const template = (await box.getAttribute('placeholder')).split('\n');
          assert.equal(template.length,3);
          await box.fill(template.map((row,i) => i ? row + String(100+i) : row).join('\n'));
          await main.getByText('Match prices',{exact:true}).click();
          await main.getByText('2 matched · 0 unmatched', {exact:false}).waitFor();
          assert.ok((await main.locator('tbody tr').count()) > 0);
          await main.getByText('Clear',{exact:true}).click();
          assert.equal(await box.inputValue(),'');
        }
        if (route.endsWith('events')) {
          await main.getByLabel('Token or pool').fill('unlikely-to-match-a-token-symbol');
          await main.getByText(/No events match|No configured market events/).waitFor();
        }
        if (route.endsWith('narratives')) {
          await main.locator('summary').first().click();
          await main.locator('tbody a').first().waitFor();
        }
        if (route.endsWith('lifecycle')) {
          await main.locator('summary').click();
          assert.equal(await main.locator('tbody tr').count(),24);
        }
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),false,'horizontal overflow');
        console.log(width,route,'ok');
      } catch (error) {
        failures.push([width,route,error.message.slice(0,220)]);
        console.log('FAILED',width,route,error.message.slice(0,150));
      }
    }
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
  server.closeAllConnections();
  await app.close();
}
// Next can install an uncaught-exception handler. Fail CI even if it logs and swallows the assertion.
if (failures.length) process.exitCode = 1;
assert.deepEqual(failures,[]);
