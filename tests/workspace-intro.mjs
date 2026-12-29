import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ baseURL: 'http://localhost:3187', reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/**', route => route.fulfill({status:503,json:{}}));
  await page.goto('/');
  const intro = page.locator('.ws-intro');
  await intro.waitFor();
  assert.deepEqual(await intro.locator('h2').allTextContents(),
    ['Build with an AI Skill', 'Import', 'Track in Real Time', 'Buy in One Click']);
  assert.match(await intro.innerText(), /virtual USD/);
  const pending = page.waitForEvent('download',{timeout:8000});
  await intro.getByText('Download AI Skill').click();
  const file = await pending;
  assert.equal(file.suggestedFilename(), 'SKILL.md');
  assert.equal(await readFile(await file.path(),'utf8'), await readFile('public/skills/token-monitor-portfolio/SKILL.md','utf8'));
  for (const url of await intro.locator('a:not([download])').evaluateAll(links=>links.map(a=>a.href))) {
    const response = await page.request.get(url,{timeout:60000});
    assert.equal(response.status(),200,url);
  }
  for (const theme of ['standard','orange']) {
    if (theme === 'orange') await page.getByRole('switch',{name:'Orange theme'}).click();
    await page.waitForSelector('html[data-theme='+theme+']');
    for (const width of [1440,1200,1024,768,390,320]) {
      await page.setViewportSize({width,height:900});
      assert(await intro.evaluate(el => el.scrollWidth <= el.clientWidth &&
        [...el.querySelectorAll('li')].every(item=>item.scrollWidth <= item.clientWidth)),theme+' '+width);
      if (process.env.TM_SCREEN && ((theme === 'standard' && width === 1440) || (theme === 'orange' && width === 390)))
        await intro.screenshot({path:process.env.TM_SCREEN+theme+'.png'});
    }
  }
  assert.deepEqual(errors,[]);
  console.log('PASS four steps, skill download, links, two themes, six widths');
} finally { await browser.close(); }
