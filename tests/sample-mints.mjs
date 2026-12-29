import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { PublicKey } from '@solana/web3.js';

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ baseURL: 'http://127.0.0.1:3479', reducedMotion:'reduce' });
const errors = [];
const requests = [];
page.on('pageerror', error => { errors.push(error.message); console.error(error.message); });
page.setDefaultTimeout(12000);
await page.route('**/api/**', route => {
  const path = new URL(route.request().url()).pathname;
  if (path === '/api/transactions') {
    const {tokenAddress} = route.request().postDataJSON();
    requests.push(tokenAddress);
    assert.equal(new PublicKey(tokenAddress).toBase58(),tokenAddress);
    if (requests.length === 3) return route.fulfill({status:503,json:{error:'Helius API key not configured'}});
    return route.fulfill({json:{transactions: requests.length === 1 ? [{
      type:'BUY', id:'trade', signature:'exampleSignature', wallet:tokenAddress, blockTime:1700000000,
      tokenAmount:123, solAmount:1, dex:'JUPITER'
    }] : [],hasMore:false,rawCount:1,fetchedAt:Date.now()}});
  }
  if (path === '/api/token-info') return route.fulfill({status:503,json:{}});
  return route.fulfill({json:{data:[],candidates:[]}});
});
const dialog = page.locator('.tm-search-dialog');
const mint = page.locator('#monitor-mint');
const screenshot = async (element,name) => {
  if (process.env.TM_SCREEN) await element.screenshot({path:process.env.TM_SCREEN + name + '.png'});
};
try {
  await page.goto('/guides',{timeout:60000});
  await page.evaluate(() => localStorage.setItem('lastTokenAddress','So11111111111111111111111111111111111111112'));
  await page.getByRole('button',{name:'Search Token Monitor'}).click();
  await dialog.waitFor();
  await screenshot(dialog,'search');
  const input = dialog.getByRole('combobox');
  await input.press('ArrowDown');
  assert.match(await dialog.locator('[aria-selected=true]').innerText(),/Smart Money/);
  await input.fill('WIF');
  await dialog.getByText('WIF trades').waitFor();
  await input.press('Escape');
  await page.getByRole('switch',{name:'Orange theme'}).click();
  await page.setViewportSize({width:320,height:760});
  await page.keyboard.press('Control+k');
  await dialog.waitFor();
  await screenshot(dialog,'mobile');
  assert(await dialog.evaluate(el=>el.scrollWidth <= el.clientWidth));
  await dialog.getByRole('button',{name:'View recent BONK trades'}).click();
  await page.locator('a[href*="exampleSignature"]').waitFor();
  assert.equal(await mint.inputValue(), requests[0]);
  assert.match(requests[0],/^DezX/);
  assert(!page.url().includes('sample='));
  await page.getByText('Stop Monitoring',{exact:true}).click();
  await page.setViewportSize({width:1440,height:900});
  await mint.evaluate(el => el.scrollIntoView({block:'center'}));
  await screenshot(page.locator('main .sample-mints').locator('..'),'field');
  await page.locator('main').getByRole('button',{name:'View recent WIF trades'}).click();
  await page.getByText(/No matching trades/).waitFor();
  assert.match(requests[1],/^EKpQ/);
  await page.getByText('Stop Monitoring',{exact:true}).click();
  await page.locator('main').getByRole('button',{name:'View recent TMR trades'}).click();
  await page.getByText('Helius API key not configured',{exact:true}).waitFor();
  assert.match(requests[2],/^AUJg/);
  assert.equal(requests.length,3);
  assert.equal(await page.evaluate(()=>localStorage.getItem('lastTokenAddress')),'So11111111111111111111111111111111111111112');
  assert.deepEqual(errors,[]);
  console.log('PASS search, keyboard, 3 sample mints, populated/empty/error states, saved mint');
} finally {await browser.close()}
