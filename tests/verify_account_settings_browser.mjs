import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const origin = process.env.TEST_PUBLIC_ORIGIN || 'http://127.0.0.1:3186';
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) throw new Error('Fixture requires a local origin');
const browser = await chromium.launch({ executablePath:process.env.TEST_CHROME_PATH, headless:true });
try {
  for (const width of [390,1365]) for (const theme of ['standard','orange']) {
    const context = await browser.newContext({ viewport:{width,height:900}, reducedMotion:'reduce' });
    await context.addInitScript(value => localStorage.setItem('tm-theme',value), theme);
    let profile = {id:'fixture-user',provider:'google',email:'fixture@example.test',walletAddress:null,avatarUrl:null,displayName:'Provider Name',profileName:null,providerDisplayName:'Provider Name'};
    const writes = [];
    let fail = false;
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === '/api/auth/session') return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({user:{id:'fixture-user',name:'Provider Name'},expires:'2099-01-01T00:00:00Z'})});
      if (url.pathname === '/api/account/profile') {
        if (fail) return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Account profile is temporarily unavailable.'})});
        if (route.request().method() === 'PATCH') {
          const body = route.request().postDataJSON(); writes.push(body);
          profile = {...profile,profileName:body.displayName,displayName:body.displayName ?? profile.providerDisplayName};
          return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({profile})});
        }
        return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({profile,membership:{plan:'premium',until:null,source:'grant'}})});
      }
      return route.continue();
    });
    const page = await context.newPage(); page.setDefaultTimeout(12000);
    await page.goto(origin+'/account/settings', {waitUntil:'domcontentloaded'});
    await page.getByLabel('Display name').fill('  Fixture Name  ');
    await page.getByRole('button',{name:'Save display name'}).click();
    await page.getByRole('status').filter({hasText:'Display name saved'}).waitFor();
    assert.deepEqual(writes[0],{displayName:'Fixture Name'});
    await page.getByRole('button',{name:'Reset to provider name'}).click();
    await page.getByRole('status').filter({hasText:'Display name saved'}).waitFor();
    assert.deepEqual(writes[1],{displayName:null});
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),false,`overflow ${width}/${theme}`);
    fail = true;
    await page.reload({waitUntil:'domcontentloaded'});
    await page.getByRole('alert').filter({hasText:'temporarily unavailable'}).waitFor();
    assert.equal(await page.getByText('Free plan').count(),0);
    await context.close();
    console.log(`settings ${width}/${theme}: passed`);
  }
} finally { await browser.close(); }
