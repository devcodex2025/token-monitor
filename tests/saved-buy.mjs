import {PublicKey} from '@solana/web3.js';
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome'});
try {
  const page=await browser.newPage({baseURL:process.env.TM_URL || 'http://localhost:3187', reducedMotion:'reduce'});
  page.setDefaultTimeout(15000);
  const errors=[];
  page.on('pageerror',e=>{console.log(e.stack?.slice(0,350));errors.push(e.message)});
  const portfolios=['stocks','crypto'].map(id=>({id,portfolioType:id,userId:'test',sessionId:id,initialCapitalCents:'10000',cashBalanceCents:'2000',reservedCashCents:'0'}));
  const holdings=['JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN','DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'].map((assetMint,id)=>({id,assetMint,assetName:['Jupiter','Bonk'][id],assetSymbol:['JUP','BONK'][id],marketValueCents:id?'2000':'6000',quantityUnits:'100000000',returnPct:id?-1.25:4.35,unrealizedPnlCents:id?'-50':'200'}));
  let positions=holdings, saved=portfolios;
  await page.route('**/api/**',route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/api/analytics/discovery' && page.url().includes('/portfolios/crypto')) return route.fulfill({json:{data:[]}});
    if(!path.startsWith('/api/demo-portfolios') && path!='/api/auth/session') return route.fulfill({status:503,json:{}});
    if(path.endsWith('/positions') && new URL(route.request().url()).searchParams.get('purpose')==='allocation'){
      return route.fulfill({json:{positions:positions.map(p=>({...p,allocationValueCents:p.stale?null:p.marketValueCents,
        quoteTimestamp:p.stale?null:Date.now()-(p.delayed?1440000:10000)}))}});
    }
    const json=path==='/api/auth/session'?{user:{id:'test',name:'Tester'},expires:'2099-01-01'}:
      path==='/api/demo-portfolios'?{portfolios:saved}:path.endsWith('/positions')?{positions}:{};
    return route.fulfill({json});
  });
  let rpcUnavailable=true;
  await page.route('**/api/portfolio-checkout/rpc',route=>{
    const body=route.request().postDataJSON();
    if(rpcUnavailable) return route.fulfill({status:503,json:{}});
    if(body.method==='getGenesisHash') return route.fulfill({json:{jsonrpc:'2.0',id:body.id,result:'5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d'}});
    assert.equal(body.method,'getAccountInfo');
    return route.fulfill({json:{jsonrpc:'2.0',id:body.id,result:{context:{slot:123},value:null}}});
  });
  await page.goto('/');
  await page.locator('.tour-install button:enabled').waitFor();
  await page.locator('.tour-steps button').nth(3).click();
  await page.locator('.tour-budget select').selectOption('crypto');
  const buy=page.locator('.saved-order > button.hold-button').first();
  const initialURL=page.url();
  await buy.click();
  assert.equal(await buy.getAttribute('data-phase'),'idle');
  assert.equal(page.url(),initialURL);
  await buy.click({delay:2200});
  await page.getByText(/Purchases paused.*RPC is unavailable/).waitFor();
  rpcUnavailable=false;
  await page.getByRole('button',{name:'Retry mainnet check'}).click();
  await page.getByText(/first purchase can create the platform USDC fee account/).waitFor();
  assert.match(page.url(),/account\/buy\?portfolio=crypto$/);
  await page.getByRole('button',{name:'Connect wallet'}).click();
  await page.locator('.wallet-adapter-modal').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'250 USDC'}).click();
  assert.match(await page.locator('.saved-review').innerText(),/187.5 USDC/);
  assert.match(await page.locator('.saved-review').innerText(),/1.25 USDC/);
  for(const width of [320,390,1280]){
    await page.setViewportSize({width,height:900});
    assert(await page.locator('.account-order').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  }
  assert.deepEqual(await page.locator('.saved-review strong').allTextContents(),['75%','25%']);
  await page.goto('/portfolios');
  await buy.press('Space',{delay:2200});
  await page.waitForURL('**/account/buy?portfolio=stocks');
  await page.getByText(/first purchase can create the platform USDC fee account/).waitFor();
  await page.goto('/portfolios/crypto');
  await buy.click({delay:2200});
  await page.getByText(/first purchase can create the platform USDC fee account/).waitFor();
  await page.getByLabel('Total budget · USDC').fill('1000');
  assert.match(await page.locator('.saved-review').innerText(),/5 USDC/);
  for (const [rows,notice] of [[[],/Add holdings/],[[{...holdings[0],stale:true}],/valuation for JUP/],[Array(51).fill(holdings[0]),/up to 50/]]) {
    positions=rows; await page.reload();
    await page.locator('.saved-review').getByText(notice).waitFor();
    assert.equal(await page.locator('.saved-review input').count(),0);
  }
  positions=Array.from({length:8},(_,i)=>({...holdings[0],id:i,assetSymbol:'TEST'+i,
    assetMint:String(new PublicKey(new Uint8Array(32).fill(i+1)))}));
  positions[0].delayed=true;
  Object.assign(positions[0],{assetMint:'XspwhyYPdWVM8XBHZnpS9hgyag9MKjLRyE3tVfmCbSr',assetSymbol:'IBMx',reference:true});
  Object.assign(positions[1],{assetMint:'XshuHQ6o6SVpUNawvnnTMxsZ4tacZsNgVCLorv7TkFq',assetSymbol:'ASMLx',reference:true});
  positions[6].stale=true;
  await page.goto('/account/buy?portfolio=stocks');
  await page.locator('.saved-review').getByText(/valuation for TEST6/).waitFor();
  assert.equal(await page.locator('.saved-review input').count(),0);
  positions[6].stale=false;
  await page.getByRole('button',{name:'Refresh prices'}).click();
  await page.getByText(/Stock prices may be delayed/).waitFor();
  await page.getByText(/IBMx, ASMLx use underlying stock prices/).waitFor();
  await page.getByLabel('Total budget · USDC').fill('800');
  assert.equal(await page.locator('.saved-review .tour-row').count(),8);
  assert.match(await page.locator('.batch-notice').innerText(),/1–1 of 8 · 100 USDC/);
  await page.getByLabel('Holdings per transaction').selectOption('3');
  assert.match(await page.locator('.batch-notice').innerText(),/1–3 of 8 · 300 USDC/);
  assert.equal(await page.getByText('This transaction',{exact:true}).count(),3);
  assert.equal(await page.getByText('Later',{exact:true}).count(),5);
  await page.getByText(/first purchase can create the platform USDC fee account/).waitFor();
  saved=[portfolios[0]];
  await page.goto('/account/buy?portfolio=crypto');
  await page.locator('.account-order').getByText('Create a portfolio first.').waitFor();
  saved=portfolios; positions=holdings;
  await page.goto('/portfolios/crypto');
  await buy.waitFor();
  for(const theme of ['standard','orange']){
    if(theme==='orange') await page.getByRole('switch',{name:'Orange theme'}).click();
    await page.waitForSelector('html[data-theme='+theme+']');
    for(const width of [1440,1024,768,390,320,1280]){
    await page.setViewportSize({width,height:960});
    assert.equal(await page.locator('.paper-table td').count(),14);
    assert(await page.locator('#demo-portfolio-holdings').evaluate(el=>el.scrollWidth<=el.clientWidth+1),String(width));
    assert(await page.locator('.paper-tools').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  }
  }
  if(process.env.TM_SCREEN) await page.screenshot({path:process.env.TM_SCREEN});
  saved=[];
  await page.goto('/');
  await page.locator('.tour-install button:enabled').waitFor();
  await page.locator('.tour-steps button').nth(3).click();
  await page.getByText(/Create a portfolio first/).waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS saved portfolios, picker, holdings, fee guard, invalid and empty states');
} finally {await browser.close()}
