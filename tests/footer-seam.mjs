import {chromium} from 'playwright-core';
import sharp from 'sharp';
import assert from 'node:assert/strict';

const browser=await chromium.launch({channel:'chrome'});
try {
  let count=0, artifacts=0;
  for(const scale of [1,1.25,2]){
    const page=await browser.newPage({deviceScaleFactor:scale,viewport:{width:1280,height:900}});
    await page.route('**/api/**',route=>route.fulfill({status:503,json:{}}));
    await page.goto(process.env.TM_URL || 'http://localhost:3187');
    await page.locator('.tour-install button:enabled').waitFor();
    const footer=page.locator('.tm-footer');
    for(const theme of ['standard','orange']){
      if(theme==='orange') await page.getByRole('switch',{name:'Orange theme'}).click();
      await page.waitForSelector('html[data-theme='+theme+']');
      for(const width of [1280,991,390]){
        await page.setViewportSize({width,height:900});
        await footer.scrollIntoViewIfNeeded();
        for(const playing of [false,true]){
          const scene=footer.locator('.tm-footer-landscape');
          if((await scene.getAttribute('data-playing'))!==String(playing))
            await scene.locator('button').click();
          await scene.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
          const box=await footer.locator('.tm-footbody').boundingBox();
          // Stay clear of the sidebar shadow on desktop.
          const clip={x:Math.ceil(box.x)+48,y:Math.floor(box.y)-2,width:Math.floor(box.width)-52,height:7};
          const png=await page.screenshot({clip});
          const pixels=await sharp(png).removeAlpha().raw().toBuffer();
          const bad=pixels.some((value,i)=>value!==pixels[pixels.length-3+i%3]);
          if(bad) {artifacts++;console.log('seam',theme,width,scale,playing)}
          count++;
        }
      }
    }
    await page.close();
  }
  console.log({count,artifacts});
  assert.equal(artifacts,0);
} finally {await browser.close()}
