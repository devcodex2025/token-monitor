import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { require as tsRequire } from 'tsx/cjs/api';

const { inspectWeightedImport, FULL_WEIGHT } = tsRequire('../lib/portfolioImportFormat.ts', import.meta.url);
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const baseURL = process.env.TM_URL || 'http://localhost:3187';
  const page = await browser.newPage({ baseURL, reducedMotion: 'reduce', permissions:['clipboard-read','clipboard-write'] });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/**', route => route.fulfill({status:503,json:{}}));
  await page.route('**/api/portfolio-checkout/rpc',route=>{
    const body=route.request().postDataJSON();
    if(body.method==='getGenesisHash') return route.fulfill({json:{jsonrpc:'2.0',id:body.id,result:'5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d'}});
    assert.equal(body.method,'getAccountInfo');
    return route.fulfill({json:{jsonrpc:'2.0',id:body.id,result:{context:{slot:123},value:null}}});
  });
  await page.goto('/');
  await page.locator('.tour-install button:enabled').waitFor();
  const intro = page.locator('.ws-intro');
  const controls = intro.locator('.tour-steps button[aria-pressed]');
  const titles = ['Build with an AI Skill', 'Import', 'Track in Real Time', 'Buy in One Click'];
  await intro.waitFor();
  assert.deepEqual(await controls.allTextContents(), titles);
  const pending = page.waitForEvent('download',{timeout:8000});
  await intro.getByText('Download AI Skill').click();
  const file = await pending;
  const skill = '/skills/token-monitor-portfolio/SKILL.md';
  const source = await readFile('public'+skill,'utf8');
  assert.equal(file.suggestedFilename(), 'SKILL.md');
  assert.equal(await readFile(await file.path(),'utf8'), source);
  await intro.getByText('Copy',{exact:true}).click();
  const command = await page.evaluate(()=>navigator.clipboard.readText());
  assert.equal(command, 'npx skills add '+baseURL+' --skill token-monitor-portfolio');
  const index = await (await page.request.get('/.well-known/agent-skills/index.json')).json();
  assert.equal(index.skills[0].name,'token-monitor-portfolio');
  const discovered = await page.request.get('/.well-known/agent-skills/token-monitor-portfolio/SKILL.md');
  assert.equal(await discovered.text(),source);
  const downloading = page.waitForEvent('download');
  await intro.locator('.tour-action').click();
  const json = await downloading;
  assert.equal(json.suggestedFilename(),'portfolio.json');
  const result = inspectWeightedImport(JSON.parse(await readFile(await json.path(),'utf8')));
  assert.deepEqual(result.issues,[]);
  assert.equal(result.totalWeight,FULL_WEIGHT);
  await controls.nth(1).click();
  const upload = intro.locator('input[type=file]');
  await upload.setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('[]')});
  await intro.getByRole('alert').waitFor();
  await upload.setInputFiles(await json.path());
  await intro.getByText('Imported',{exact:true}).waitFor();
  assert.equal(await intro.locator('.tour-list code').count(),3);
  await page.route('**/api/cg/tokens/multi/**',route => route.fulfill({json:{
    data:[{attributes:{address:result.rows[0].mint,price_usd:'0.2345'}}],meta:{fetchedAt:Date.now(),stale:false}
  }}));
  await controls.nth(2).click();
  await intro.getByText('$0.2345',{exact:true}).waitFor();
  assert.equal(await intro.locator('.tour-list a').count(),3);
  assert.equal(await intro.getByText('—',{exact:true}).count(),2);
  await controls.nth(3).click();
  await intro.getByText(/first purchase can create the platform USDC fee account/).waitFor();
  await intro.getByRole('button',{name:'Connect wallet'}).waitFor();
  await intro.getByPlaceholder('0.00').fill('1000');
  assert.match(await intro.innerText(),/5 USDC/);
  assert.equal(await intro.locator('.tour-list code').count(),3);
  assert.equal(await intro.getByRole('button',{name:/Buy portfolio/}).count(),0);
  await controls.nth(1).click();
  await intro.getByText('Clear import').click();
  for (const theme of ['standard','orange']) {
    if (theme === 'orange') await page.getByRole('switch',{name:'Orange theme'}).click();
    await page.waitForSelector('html[data-theme='+theme+']');
    for (const width of [1440,1200,1024,768,390,320]) {
      await page.setViewportSize({width,height:1100});
      for (const [i,title] of titles.entries()) {
        await controls.nth(i).click();
        assert.equal(await intro.locator('h1').innerText(),title);
        assert(await intro.evaluate(el => el.scrollWidth <= el.clientWidth &&
          [...el.querySelectorAll('button,code,.tour-sheet,.tour-copy')].every(item=>item.scrollWidth <= item.clientWidth+1)),theme+' '+width+' '+title);
        if (theme==='standard' && width===1440) {
          for (const url of await intro.locator('a:not([download])').evaluateAll(links=>links.map(a=>a.href))) {
            const response = await page.request.get(url,{timeout:60000});
            assert.equal(response.status(),200,url);
          }
          if(i===2) {
            await intro.getByRole('slider').press('End');
            assert.match(await intro.innerText(),/1,084/);
          }
          if(i===3) {
            assert.match(await intro.innerText(),/0\.5% platform fee/);
            assert.equal(await intro.getByRole('button',{name:'Import portfolio.json'}).count(),1);
          }
        }
        if (process.env.TM_SCREEN && ((theme === 'standard' && width === 1440) || (theme === 'orange' && width === 390))) {
          await page.evaluate(()=>window.scrollTo(0,0));
          await intro.screenshot({path:process.env.TM_SCREEN+theme+i+'.png'});
        }
      }
    }
  }
  await page.setViewportSize({width:1440,height:1000});
  await controls.first().click();
  await intro.getByLabel('Play demo').waitFor();
  await page.emulateMedia({reducedMotion:'no-preference'});
  await intro.getByLabel('Pause demo').waitFor();
  await intro.getByRole('heading',{name:'Import',exact:true}).waitFor({timeout:12000});
  await intro.getByLabel('Pause demo').click();
  await intro.getByLabel('Play demo').waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS discovery, clipboard, sample JSON, 4 scenes, links, chart, import, fee guard, two themes, six widths, autoplay and pause');
} finally { await browser.close(); }
