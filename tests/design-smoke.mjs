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
    path === '/api/stocks/overview' ? {totals:{verifiedStocks:3,verifiedEtfs:0,activeIssuers:1},coverage:{}} :
    path === '/api/analytics/discovery' ? {meta:{scannedPools:120,passedCount:15,generatedAt:Date.now()}} : {};
  return route.fulfill({ json, status: missing && path === '/api/markets' ? 503 : 200 });
});
async function checkWidth(width) {
  await page.setViewportSize({width,height:900});
  await page.evaluate(async () => {
    const content = document.querySelector('.tm-content');
    if (!content) throw Error('Missing dashboard');
    await Promise.allSettled(content.getAnimations().map(animation => animation.finished));
    if (innerWidth >= 1024 && document.querySelector('.tm-shell[data-sidebar=open]') &&
        document.querySelector('main').getBoundingClientRect().left < document.querySelector('#desktop-nav').getBoundingClientRect().right)
      throw Error('Sidebar covers content');
  });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'overflow at '+width);
}
try {
  await page.goto('/', {timeout:120000});
  async function checkIcons(color) {
    assert.equal(await page.locator('.tm-service svg').count(), 5);
    const colors = await page.locator('.tm-service svg, .tm-nav-link svg, .nav-toggle svg').evaluateAll(
      icons => [...new Set(icons.map(icon => getComputedStyle(icon).stroke))]
    );
    assert.deepEqual(colors, [color]);
  }
  await page.waitForSelector('.pulse-ring svg');
  await checkIcons('rgb(72, 225, 176)');
  assert.equal(await page.locator('.pulse-value a').innerText(),'$175.00');
  for (const width of [1440,1024,768,390,320]) await checkWidth(width);
  await checkWidth(1440);
  await page.waitForFunction(() => Array.from(document.querySelectorAll('.pulse-ring path')).filter(p => p.getAttribute('fill') !== 'transparent' && p.getTotalLength() > 80).length >= 3);
  if (process.env.TM_SCREEN) await page.screenshot({path:process.env.TM_SCREEN});
  await page.locator('.pulse-switch button').first().click();
  assert.equal(await page.locator('.pulse-value a').innerText(),'$96,000.00');
  await page.getByRole('switch',{name:'Orange theme'}).click();
  await page.waitForSelector('html[data-theme=orange]');
  await checkIcons('rgb(255, 136, 60)');
  if (process.env.TM_SCREEN) await page.screenshot({path:process.env.TM_SCREEN + '.orange.png'});
  await page.getByRole('button',{name:'Hide sidebar'}).click();
  await page.waitForSelector('.tm-shell[data-sidebar=closed]');
  await page.getByRole('button',{name:'Minimize sidebar'}).click();
  await page.waitForSelector('.tm-shell[data-sidebar=mini]');
  await checkWidth(390);
  if (process.env.TM_SCREEN) await page.screenshot({path:process.env.TM_SCREEN + '.mobile.png'});
  await page.getByRole('button',{name:'Open navigation'}).click();
  await page.waitForSelector('#mobile-nav[open]');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#mobile-nav[open]', {state:'hidden'});
  missing = true;
  await page.reload();
  await page.waitForSelector('html[data-theme=orange] .pulse-empty:has-text("Market data unavailable")');
  assert.equal(await page.locator('.pulse-empty').innerText(), 'Market data unavailable');
  await page.evaluate(() => localStorage.removeItem('tm-sidebar'));
  for (const route of ['/guides','/portfolios','/analytics/lifecycle','/pricing','/monitor','/stocks','/watchlist']) {
    await page.goto(route, {timeout:90000});
    await page.waitForSelector('main h1');
    if (route === '/analytics/lifecycle') await page.waitForSelector('.tm-metrics dd');
    for (const width of [390, 768, 1280, 1440]) await checkWidth(width);
    await page.getByRole('switch',{name:'Orange theme'}).click();
    await checkWidth(390);
    console.log('PASS', route);
  }
  await page.emulateMedia({reducedMotion:'no-preference'});
  missing = false;
  await page.goto('/');
  await page.waitForSelector('.pulse-ring svg');
  await page.waitForFunction(() => document.querySelector('.ws-tile:nth-child(2) b [aria-hidden]')?.textContent === '120');
  await page.locator('.pulse-price svg').hover();
  await page.waitForSelector('.pulse-price svg text');
  await page.route('**/api/auth/session', route => route.fulfill({json:{user:{name:'Demo account',id:'fixture'}}}));
  await page.route('**/api/demo-portfolios', route => route.fulfill({json:{portfolios:[
    {portfolioType:'stocks',cashBalanceCents:'1234500'}, {portfolioType:'crypto',cashBalanceCents:'900000'}
  ]}}));
  await page.goto('/portfolios');
  await page.waitForSelector('.tm-portfolio-card strong');
  assert.match((await page.locator('.tm-portfolio-card strong').first().innerText()).replace(/\D/g,''), /^1234500$/);
  assert.equal(await page.locator('.tm-portfolio-card').count(), 2);
  for (const width of [320,390,1280,1440]) await checkWidth(width);
  if (process.env.TM_SCREEN) await page.screenshot({path:process.env.TM_SCREEN + '.funds.png'});
  console.log('PASS motion, chart cursor, demo balances');
  assert.deepEqual(errors, []);
  console.log('PASS markets, widths, theme persistence, unavailable data');
} finally { await browser.close(); }
