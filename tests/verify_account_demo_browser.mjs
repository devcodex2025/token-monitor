import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

// Local-only fixtures. All prices, balances and trade records below are synthetic.
const origin = process.env.TEST_PUBLIC_ORIGIN || 'http://127.0.0.1:3186';
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) throw new Error('Fixture requires a local origin');
const mint = 'So11111111111111111111111111111111111111112';
const position = { id:'p1', assetMint:mint, assetName:'Solana', assetSymbol:'SOL', quantityUnits:'200000000', averageEntryPriceUsd:'100', currentPriceUsd:'110', marketValueCents:'22000', unrealizedPnlCents:'2000', returnPct:10 };
const tokenMint = 'FixtureTokenMint11111111111111111111111111111';
const token = { ...position, id:'p2', assetMint:tokenMint, assetName:'Fixture token', assetSymbol:'FIX' };
const trade = { ...position, id:'t1', side:'buy', executionPriceUsd:'100', grossValueCents:'20000', tradingFeeCents:'10', netValueCents:'20010', realizedPnlCents:null, dataSource:'Synthetic fixture', executedAt:1700000000000 };
const portfolio = { id:'fixture', portfolioType:'crypto', sessionId:'fixture-session', initialCapitalCents:'10000000', cashBalanceCents:'9980000' };
const stock = { ...position, id:'stock-p1', assetMint:'FixtureStockMint11111111111111111111111111111', assetName:'Fixture stock', assetSymbol:'FIXx' };
const analytics = { portfolioValueCents:'10002000', initialCapitalCents:'10000000', cashBalanceCents:'9980000', realizedPnlCents:'0', unrealizedPnlCents:'2000', totalReturnPct:0.02, activePositionCount:1, completedTradeCount:1, dataSource:'Synthetic fixture', observedAt:1700000000000 };
const browser = await chromium.launch({ executablePath:process.env.TEST_CHROME_PATH, headless:true });
const failures = [];
try {
  for (const width of [390, 1365]) for (const theme of ['standard','orange']) {
    let batches = [];
    const context = await browser.newContext({ viewport:{width,height:900}, reducedMotion:'reduce' });
    await context.addInitScript(theme => localStorage.setItem('tm-theme',theme),theme);
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.hostname === 'fixture.invalid') return route.fulfill({ status:200, contentType:'image/png', body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64') });
      if (url.origin !== origin) return route.abort();
      const path = url.pathname;
      let body;
      if (path === '/api/auth/session') body = { user:{id:'fixture-user',name:'Fixture'}, expires:'2099-01-01T00:00:00.000Z' };
      else if (path === '/api/demo-portfolios') body = { portfolios:[portfolio,{...portfolio,id:'stock-fixture',portfolioType:'stocks'}], plan:'premium' };
      else if (path.endsWith('/positions')) body = { positions:path.includes('/stock-fixture/') ? [stock] : [position,token] };
      else if (path.endsWith('/analytics')) body = analytics;
      else if (path.endsWith('/trades')) body = { trades:[trade] };
      else if (path.endsWith('/events')) body = { events:[] };
      else if (path.endsWith('/orders')) body = { orders:[] };
      else if (path.startsWith('/api/demo-portfolios/') && path.endsWith('/history')) body = { snapshots:[] };
      else if (path === '/api/stocks') body = {data:[{mintAddress:stock.assetMint,companyName:stock.assetName,tokenTicker:stock.assetSymbol,logoUrl:'https://fixture.invalid/stock.png'}]};
      else if (path === '/api/analytics/discovery') body = { candidates:[] };
      else if (path.startsWith('/api/cg/tokens/multi/')) { batches.push(decodeURIComponent(path.split('/').pop())); body = { data:[{attributes:{address:tokenMint,image_url:'https://fixture.invalid/token.png'}}], meta:{} }; }
      if (body) return route.fulfill({ status:200, contentType:'application/json', body:JSON.stringify(body) });
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    for (const [path,caption] of [['/portfolios/crypto','Demo portfolio holdings'],['/portfolios/crypto/history','Executed demo trades']]) {
      await page.goto(origin+path, { waitUntil:'domcontentloaded' });
      try { await page.getByText('Solana', { exact:true }).first().waitFor();
        if (path === '/portfolios/crypto') await page.locator('img[src="https://fixture.invalid/token.png"]').waitFor(); } catch (error) { console.log('PAGE TEXT', (await page.locator('body').innerText()).slice(0, 2000)); throw error; }
      const result = await page.evaluate(() => ({ overflow:document.documentElement.scrollWidth > innerWidth, logo:!!document.querySelector('img[src*="solana-logomark"]'), caption:[...document.querySelectorAll('caption')].map(c => c.textContent), offenders:[...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1 && getComputedStyle(e).position !== 'fixed').slice(0,5).map(e => [e.tagName,e.className?.toString().slice(0,100), Math.round(e.getBoundingClientRect().right)]), region:!!document.querySelector('[role="region"][tabindex="0"]') }));
      console.log(JSON.stringify({width,theme,path,...result}));
      if (path === '/portfolios/crypto') {
        const layout = await page.evaluate(() => {
          const holdings = document.querySelector('#demo-portfolio-holdings').getBoundingClientRect();
          const trade = [...document.querySelectorAll('h2')].find(node => node.textContent === 'Simulated trade').getBoundingClientRect();
          const importer = document.querySelector('#json-import-title').getBoundingClientRect();
          return { holdingsWidth: holdings.width, viewport: innerWidth, tradeTop: trade.top, importTop: importer.top };
        });
        assert.ok(layout.tradeTop < layout.importTop, 'trade form precedes import');
        if (width === 1365) assert.ok(layout.holdingsWidth >= 900, 'holdings uses the available desktop width');
      }
      try { assert.equal(result.overflow,false,'page overflow'); assert.equal(result.logo,true,'SOL logo'); assert.ok(result.caption.includes(caption),'table caption'); assert.equal(result.region,true,'keyboard-scrollable table region'); } catch (error) { failures.push(`${width}/${theme}/${path}: ${error.message}`); }
    }
    await page.goto(origin+'/portfolios/stocks', { waitUntil:'domcontentloaded' });
    await page.getByText('Fixture stock', { exact:true }).first().waitFor();
    await page.locator('img[src="https://fixture.invalid/stock.png"]').first().waitFor();
    assert.equal(batches.filter(batch => batch.split(',').includes(tokenMint)).length, 1, 'one deduplicated metadata batch');
    await context.close();
  }
  const missingId = await browser.newContext();
  await missingId.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/api/auth/session') return route.fulfill({ status:200, contentType:'application/json', body:JSON.stringify({user:{name:'Fixture'},expires:'2099-01-01T00:00:00.000Z'}) });
    return route.continue();
  });
  const recoveryPage = await missingId.newPage();
  for (const path of ['/portfolios/crypto','/portfolios/crypto/history','/portfolios/crypto/analytics']) {
    await recoveryPage.goto(origin+path, {waitUntil:'domcontentloaded'});
    await recoveryPage.getByRole('alert').filter({hasText:'session is missing an account ID'}).waitFor();
  }
  await missingId.close();
} finally { await browser.close(); }
if (failures.length) { console.error(failures.join('\n')); process.exitCode = 1; }
