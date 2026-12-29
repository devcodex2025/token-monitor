// Run against a local Next server with Chrome installed.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ baseURL: 'http://127.0.0.1:3479', reducedMotion: 'reduce' });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
let missing = false;
const quotes = ['Bitcoin','Ethereum','Solana'].map((name,i) => ({
  name, symbol:['BTC','ETH','SOL'][i], id:name.toLowerCase(), price:[96000,3000,175][i],
  volume:[31e9,18e9,8e9][i], marketCap:1e11, change:2.33, updated:new Date().toISOString(),
  points:Array.from({length:168}, (_,j) => 150 + j/8 + Math.sin(j/10)*5 + Math.sin(j/3)*2)
}));
await page.route('**/api/**', route => {
  const path = new URL(route.request().url()).pathname;
  const json = path === '/api/markets' ? quotes : path === '/api/stocks' ? {data:[]} :
    path === '/api/analytics/discovery' ? {meta:{scannedPools:120,passedCount:15,generatedAt:Date.now()}} : {};
  return route.fulfill({ json, status: missing && path === '/api/markets' ? 503 : 200 });
});
async function checkWidth(width) {
  await page.setViewportSize({width,height:900});
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'overflow at '+width);
}
try {
  await page.goto('/', {timeout:120000});
  await page.waitForSelector('.pulse-ring svg');
  assert.equal(await page.locator('.pulse-value a').innerText(),'$175.00');
  for (const width of [1440,1024,768,390,320]) await checkWidth(width);
  await checkWidth(1440);
  await page.waitForFunction(() => Array.from(document.querySelectorAll('.pulse-ring path')).filter(p => p.getAttribute('fill') !== 'transparent' && p.getTotalLength() > 80).length >= 3);
  if (process.env.TM_SCREEN) await page.screenshot({path:process.env.TM_SCREEN});
  await page.locator('.pulse-switch button').first().click();
  assert.equal(await page.locator('.pulse-value a').innerText(),'$96,000.00');
  await page.getByRole('switch',{name:'Orange theme'}).click();
  await page.waitForSelector('html[data-theme=orange]');
  missing = true;
  await page.reload();
  await page.waitForSelector('html[data-theme=orange] .pulse-empty');
  assert.equal(await page.locator('.pulse-empty').innerText(), 'Market data unavailable');
  assert.deepEqual(errors, []);
  console.log('PASS markets, widths, theme persistence, unavailable data');
} finally { await browser.close(); }
