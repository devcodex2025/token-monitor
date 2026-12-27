import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { PublicKey } from '@solana/web3.js';
import nacl from 'tweetnacl';
import bs58 from 'bs58';
import { chromium } from 'playwright-core';
import { postgres } from '../lib/postgres';
import { localDatabase } from './localDatabase';
import nextConfig from '../next.config.mjs';

// Actual Next/Auth/PostgreSQL flow. Quotes are explicit offline provider fixtures;
// every network request outside the loopback application is prohibited.
const cleanup = await localDatabase();
const server = createServer();
const realFetch = globalThis.fetch;
let app, browser;
let assertionsPassed = false;
try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  Object.assign(process.env, { NEXTAUTH_URL: origin, NEXTAUTH_SECRET: randomUUID(), COINGECKO_PRO_API_KEY: 'offline-account-demo-fixture' });
  for (const name of ['marketWarmup','priceAlert','demoPortfolioOrder','signal']) globalThis[`__${name}WorkerStarted`] = true;
  const sol = 'So11111111111111111111111111111111111111112';
  const stockMint = new PublicKey(new Uint8Array(32).fill(21)).toBase58();
  globalThis.__tokenStockDiscovery = { assets:[{ mintAddress:stockMint,tokenTicker:'FIXx',underlyingTicker:'FIX',companyName:'Offline stock fixture',logoUrl:null }], checkedAt:Date.now(),sourceStatus:'fixture',coverageLimitations:[] };
  let unavailable = false;
  globalThis.__cgInFlight = new class extends Map {
    get(key) {
      const match = /^cg:coingecko-pro:(simple_price|tokens_multi|onchain_price):(.+)$/.exec(key);
      if (!match) throw new Error('Offline fixture rejects an unconfigured provider boundary');
      const mints = decodeURIComponent(match[2]).split(',');
      const seconds = Math.floor(Date.now()/1000);
      const data = match[1] === 'simple_price'
        ? Object.fromEntries(unavailable ? [] : mints.map(mint => [mint,{usd:3.5,last_updated_at:seconds}]))
        : match[1] === 'onchain_price'
        ? {data:{attributes:{token_prices:{},last_trade_timestamp:{}}}}
        : {data:mints.map(mint=>({id:mint,type:'token',attributes:{address:mint,name:mint===sol?'Solana':'Offline stock fixture',symbol:mint===sol?'SOL':'FIXx',image_url:null}})),included:[]};
      return Promise.resolve({data,cached:false,fetchedAt:Date.now(),expiresAt:Date.now()+60000});
    }
  }();
  globalThis.fetch = (input,init) => {
    const url=new URL(input.url??input);
    if(url.origin!==origin)throw new Error('Offline fixture prohibited an external request');
    return realFetch(input,init);
  };
  const {default:next}=await import('next');
  app=next({dev:false,hostname:'127.0.0.1',port:server.address().port,conf:{...nextConfig,experimental:{...nextConfig.experimental,isrFlushToDisk:false}}});
  await app.prepare();server.on('request',app.getRequestHandler());
  class Client {
    cookies=new Map();
    async request(path,options={}) {
      const headers=new Headers(options.headers);
      headers.set('cookie',[...this.cookies].map(([k,v])=>`${k}=${v}`).join('; '));
      headers.set('origin',origin);
      const response=await realFetch(origin+path,{...options,headers,redirect:'manual'});
      for(const cookie of response.headers.getSetCookie()){const [pair]=cookie.split(';');const at=pair.indexOf('=');this.cookies.set(pair.slice(0,at),pair.slice(at+1));}
      return response;
    }
    async json(path,method='GET',body){const response=await this.request(path,{method,headers:{'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});return{status:response.status,payload:await response.json()};}
    async login(){
      const key=nacl.sign.keyPair(),address=bs58.encode(key.publicKey);
      const challenge=await this.json('/api/auth/wallet-challenge','POST',{address});assert.equal(challenge.status,200);
      const csrf=await this.json('/api/auth/csrf');
      const signature=bs58.encode(nacl.sign.detached(new TextEncoder().encode(challenge.payload.message),key.secretKey));
      const response=await this.request('/api/auth/callback/wallet',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({csrfToken:csrf.payload.csrfToken,address,nonce:challenge.payload.nonce,signature,json:'true'})});
      assert.equal(response.status,200);
      const session=await this.json('/api/auth/session');assert.ok(session.payload.user?.id);return session.payload.user.id;
    }
  }
  const alice=new Client(),bob=new Client(),anonymous=new Client();
  await alice.login();await bob.login();
  assert.equal((await anonymous.json('/api/account/profile')).status,401);
  browser=await chromium.launch({headless:true,executablePath:process.env.TEST_CHROME_PATH});
  const context=await browser.newContext({viewport:{width:1365,height:950}});
  await context.addCookies([...alice.cookies].map(([name,value])=>({name,value,url:origin})));
  await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  const page=await context.newPage();page.setDefaultTimeout(20000);
  page.on('dialog',dialog=>dialog.accept());
  await page.goto(origin+'/account/settings',{waitUntil:'domcontentloaded'});
  await page.getByLabel('Display name',{exact:true}).fill('Offline Paper Trader');
  await page.getByRole('button',{name:'Save display name',exact:true}).click();
  await page.getByText('Display name saved.',{exact:true}).waitFor();
  assert.equal((await alice.json('/api/account/profile')).payload.profile.displayName,'Offline Paper Trader');
  assert.notEqual((await bob.json('/api/account/profile')).payload.profile.displayName,'Offline Paper Trader');
  await page.goto(origin+'/account');assert.ok((await page.locator('body').innerText()).includes('Offline Paper Trader'));
  await page.goto(origin+'/portfolios/crypto');
  await page.getByRole('button',{name:'Create demo portfolio',exact:true}).click();
  await page.getByLabel('Or enter Solana mint').fill(sol);
  await page.getByLabel('Fractional quantity',{exact:true}).fill('1.25');
  const buy=page.waitForResponse(response=>response.url().includes('/orders')&&response.request().method()==='POST');
  await page.getByRole('button',{name:'Simulate Buy',exact:true}).click();
  assert.equal((await buy).status(),200);
  await page.locator('#demo-portfolio-holdings').getByText('Solana',{exact:true}).waitFor();
  const list=await alice.json('/api/demo-portfolios'),portfolio=list.payload.portfolios.find(p=>p.portfolioType==='crypto');
  assert.ok(portfolio);
  const id=portfolio.id;
  assert.equal((await bob.json(`/api/demo-portfolios/${id}/positions`)).status,404);
  assert.equal((await bob.json(`/api/demo-portfolios/${id}/reset`,'POST',{startingCapitalUsd:'500'})).status,404);
  const trades=(await alice.json(`/api/demo-portfolios/${id}/trades`)).payload.trades;
  assert.equal(trades.length,1);assert.equal(trades[0].quantityUnits,'125000000');
  const updated=(await alice.json('/api/demo-portfolios')).payload.portfolios.find(p=>p.id===id);
  assert.equal(BigInt(updated.cashBalanceCents),BigInt(updated.initialCapitalCents)-BigInt(trades[0].netValueCents));
  await page.reload();await page.locator('#demo-portfolio-holdings').getByText('Solana',{exact:true}).waitFor();
  await page.goto(origin+'/portfolios/crypto/history');await page.getByText('Solana',{exact:true}).first().waitFor();
  await page.goto(origin+'/portfolios/crypto/analytics');
  await page.getByText('Active positions',{exact:true}).waitFor();
  await page.getByRole('heading',{name:'Portfolio equity curve',exact:true}).waitFor();
  assert.match(await page.getByRole('region',{name:'Portfolio analytics',exact:true}).innerText(),/Active positions\s+1/i);
  assert.equal((await alice.request(`/api/demo-portfolios/${id}/export`)).status,200);
  const pending=await alice.json(`/api/demo-portfolios/${id}/orders`,'POST',{assetMint:sol,side:'buy',quantity:'1',orderType:'limit',limitPriceUsd:'1',idempotencyKey:'offline-manual-check'});
  assert.equal(pending.status,201,pending.payload.error);
  assert.equal(pending.payload.status,'pending');
  await postgres.prepare('UPDATE token_monitor.demo_portfolio_orders SET expires_at = 1 WHERE id = ?').run(pending.payload.orderId);
  await page.goto(origin+'/portfolios/crypto');
  const checked=page.waitForResponse(response=>response.url().endsWith('/api/demo-portfolios/process-orders')&&response.request().method()==='POST');
  await page.getByRole('button',{name:'Check pending orders',exact:true}).click();
  assert.equal((await checked).status(),200);
  await page.getByRole('status').filter({hasText:'1 reviewed, 0 filled, 1 expired'}).waitFor();
  assert.equal((await alice.json(`/api/demo-portfolios/${id}/orders?status=pending`)).payload.orders.length,0);
  const stock=await alice.json('/api/demo-portfolios','POST',{portfolioType:'stocks',startingCapitalUsd:'1000'});assert.equal(stock.status,201);
  const stockOrder=await alice.json(`/api/demo-portfolios/${stock.payload.portfolio.id}/orders`,'POST',{assetMint:stockMint,side:'buy',quantity:'1',orderType:'market',idempotencyKey:'offline-stock-buy'});assert.equal(stockOrder.status,200,stockOrder.payload.error);
  unavailable=true;
  const failed=await alice.json(`/api/demo-portfolios/${id}/quote`,'POST',{assetMint:sol});assert.notEqual(failed.status,200);
  unavailable=false;
  const reset=await alice.json(`/api/demo-portfolios/${id}/reset`,'POST',{startingCapitalUsd:'500'});assert.equal(reset.status,200);
  assert.equal((await alice.json(`/api/demo-portfolios/${id}/positions`)).payload.positions.length,0);
  await context.close();
  assertionsPassed = true;
} catch (error) {
  // Next installs its own uncaught handler; an assertion must still fail CI.
  process.exitCode=1;
  console.error(error);
} finally {
  globalThis.fetch=realFetch;
  // Run every teardown even if another teardown fails. Next must not hide a
  // cleanup rejection behind its uncaught-exception logger and return exit 0.
  for (const teardown of [
    () => browser?.close(),
    () => server.listening ? new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve())) : undefined,
    () => app?.close(),
    () => cleanup(),
  ]) {
    try { await teardown(); } catch (error) { process.exitCode=1; console.error(error); }
  }
}
if (assertionsPassed && !process.exitCode) {
  console.log('Actual wallet sessions, profile save, dashboard, browser portfolio creation/trade/reload/history/analytics, isolated stock trade, export/reset, cross-account denial and unavailable quote passed. Offline provider fixtures only; no real funds.');
}
