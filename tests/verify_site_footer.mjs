import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
// Standalone tsx rendering uses the existing React runtime; no app server or network.
globalThis.React = React;
const { default: SiteFooter } = await import('../components/SiteFooter.tsx');
const html = renderToStaticMarkup(React.createElement(SiteFooter));
const anchors = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map(([, attrs, content]) => ({ attrs, content }));
const discord = anchors.filter(a => a.attrs.includes('href="https://t.co/NJfEyNLELJ"'));
assert.equal(discord.length, 1, 'footer exposes the exact requested Discord invite once');
assert.match(discord[0].content, /Discord/);
for (const name of ['Discord', 'GitHub', 'Bags', 'Photon', 'Axiom', 'Solscan', 'Data provided by CoinGecko']) {
  const link = anchors.find(a => a.content.includes(name));
  assert.ok(link, `${name} link remains present`);
  assert.match(link.attrs, /target="_blank"/);
  assert.match(link.attrs, /rel="noopener noreferrer"/);
  assert.match(link.content, /aria-hidden="true"/, `${name} icon is decorative`);
  assert.match(link.content, /(?:<img\b|<svg\b)/, `${name} has an icon`);
}
for (const [, src] of html.matchAll(/<img\b[^>]*src="([^"]+)"/g)) {
  assert.ok(src.startsWith('/'), 'footer icons never request an external icon service');
  assert.ok(existsSync(new URL(`../public${src}`, import.meta.url)), `${src} is bundled locally`);
}
console.log('Footer Discord destination, service icons, safe external links and bundled assets passed.');

if (process.env.TEST_CHROME_PATH) {
  const { chromium } = await import('playwright-core');
  const { readFile, mkdir } = await import('node:fs/promises');
  const { resolve, sep } = await import('node:path');
  const css = (await Promise.all(['commerce.css', 'orange.css'].map(file => readFile(new URL(`../app/${file}`, import.meta.url), 'utf8')))).join('\n');
  const publicRoot = resolve(new URL('../public', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
  const browser = await chromium.launch({ executablePath: process.env.TEST_CHROME_PATH, headless: true });
  try {
    for (const width of [390, 1365]) for (const theme of ['standard', 'orange']) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        const file = resolve(publicRoot, '.' + decodeURIComponent(url.pathname));
        if (url.hostname !== 'footer.test' || !file.startsWith(publicRoot + sep)) return route.abort();
        const body = await readFile(file).catch(() => null);
        if (!body) return route.abort();
        const type = file.endsWith('.svg') ? 'image/svg+xml' : file.endsWith('.ico') ? 'image/x-icon' : 'image/png';
        return route.fulfill({ contentType: type, body });
      });
      await page.setContent(`<!doctype html><html data-theme="${theme}"><head><base href="https://footer.test/"><style>body{margin:0;font-family:Inter,ui-sans-serif,system-ui,sans-serif}${css}</style></head><body id="top">${html}</body></html>`);
      const footer = page.getByRole('contentinfo');
      for (const image of await footer.locator('.tm-service-icon img').all()) {
        await image.scrollIntoViewIfNeeded();
        await image.evaluate(img => img.decode());
        assert.ok(await image.evaluate(img => img.complete && img.naturalWidth > 0), 'local icon decoded');
      }
      const iconFilters = await footer.locator('.tm-service-icon').evaluateAll(icons => icons.map(icon => getComputedStyle(icon).filter));
      assert.equal(iconFilters.length, 7);
      assert.ok(iconFilters.every(filter => filter.includes('grayscale(1)')), 'all footer service icons stay monochrome in both themes');
      assert.equal(await footer.locator('.tm-service-icon img').count(), 6);
      assert.equal(await footer.getByRole('link', { name: 'Photon', exact: true }).locator('svg').count(), 1);
      const discordLink = footer.getByRole('link', { name: 'Discord', exact: true });
      assert.equal(await discordLink.getAttribute('href'), 'https://t.co/NJfEyNLELJ');
      await discordLink.focus();
      assert.equal(await discordLink.evaluate(link => getComputedStyle(link).outlineStyle), 'solid', 'visible keyboard focus');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'footer has no page overflow');
      if (process.env.TEST_CAPTURE_DIR) {
        await mkdir(process.env.TEST_CAPTURE_DIR, { recursive: true });
        await page.screenshot({ path: resolve(process.env.TEST_CAPTURE_DIR, `footer-${width}-${theme}.png`), fullPage: true });
      }
      console.log(`Footer browser passed: ${width}px/${theme}, 6 loaded local logos, Photon icon, keyboard focus and no overflow.`);
      await page.close();
    }
  } finally { await browser.close(); }
}
