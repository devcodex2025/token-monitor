import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const origin = process.env.TEST_PUBLIC_ORIGIN || 'http://127.0.0.1:3199';
assert.match(origin, /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/);

const stockLabel = 'Verified stock or ETF mint';
const tokenLabel = 'Token mint verified by Jupiter';
const verifiedMint = 'So11111111111111111111111111111111111111112';
const stock = {
  mintAddress: 'nvidia-fixture',
  tokenTicker: 'NVDAX',
  companyName: 'NVIDIA Extended Company Name for a Narrow Search Result',
  verificationStatus: 'verified',
  category: 'Tokenized stock',
  volume24hUsd: 1000,
  tokenPriceUsd: 139.91,
  change24hPct: -1.17,
  points: [140, 138, 139.91],
};
const unverifiedStock = { ...stock, mintAddress: 'unverified-fixture', tokenTicker: 'UNVR', companyName: 'Unverified fixture', verificationStatus: 'unverified' };
const candidates = [
  { tokenAddress: verifiedMint, tokenSymbol: 'FIX', tokenName: 'Verified fixture token with a long search result name' },
  { tokenAddress: 'other-fixture', tokenSymbol: 'OTHER', tokenName: 'Other fixture token' },
];

async function checkBadge(badge, background, stroke) {
  await badge.waitFor({ state: 'visible' });
  const styles = await badge.evaluate(element => {
    const svg = element.querySelector('svg');
    const path = svg.querySelector('path');
    const badgeRect = element.getBoundingClientRect();
    const svgRect = svg.getBoundingClientRect();
    return {
      background: getComputedStyle(element).backgroundColor,
      stroke: getComputedStyle(path).stroke,
      badge: [badgeRect.width, badgeRect.height],
      icon: [svgRect.width, svgRect.height],
      inset: [svgRect.left - badgeRect.left, svgRect.top - badgeRect.top],
      filter: getComputedStyle(svg).filter,
    };
  });
  assert.deepEqual(styles, { background, stroke, badge: [15, 15], icon: [11, 11], inset: [2, 2], filter: 'none' });
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const width of [390, 1000, 1365]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(15000);
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      const fixtures = {
        '/api/auth/session': {},
        '/api/stocks': { data: [stock, unverifiedStock], checkedAt: 1700000000000 },
        '/api/markets': [],
        '/api/analytics/discovery': { candidates, meta: { scannedPools: 2, passedCount: 0 } },
        '/api/verified-mints': url.searchParams.get('type') === 'crypto' ? [verifiedMint] : [],
      };
      if (url.pathname in fixtures) return route.fulfill({ json: fixtures[url.pathname] });
      if (url.pathname.startsWith('/api/stocks/logo/')) return route.fulfill({ status: 404 });
      return route.continue();
    });
    await page.goto(origin);
    const cards = page.getByRole('region', { name: 'Tokenized stocks by 24-hour volume' });
    const card = cards.getByRole('link').filter({ hasText: 'NVDAX' });
    const theme = page.getByRole('switch', { name: 'Orange theme' });

    for (const orange of [false, true]) {
      if (orange) await theme.click();
      await page.waitForFunction(current => document.documentElement.dataset.theme === current, orange ? 'orange' : 'standard');
      const background = orange ? 'rgb(255, 136, 60)' : 'rgb(72, 225, 176)';
      const stroke = orange ? 'rgb(11, 11, 13)' : 'rgb(10, 14, 20)';
      await checkBadge(card.getByRole('img', { name: stockLabel }), background, stroke);
      assert.equal(await cards.getByRole('img', { name: stockLabel }).count(), 1);
      const chart = card.getByRole('img', { name: /7-day price history/ });
      assert.match(await chart.evaluate(svg => getComputedStyle(svg).filter), /drop-shadow/);

      await page.getByRole('button', { name: 'Search Token Monitor' }).click();
      await page.getByRole('combobox').fill('fixture');
      const search = page.getByRole('listbox', { name: 'Search destinations' });
      const stockBadge = search.getByRole('img', { name: stockLabel });
      const tokenBadge = search.getByRole('img', { name: tokenLabel });
      await checkBadge(stockBadge, background, stroke);
      await checkBadge(tokenBadge, background, stroke);
      assert.equal(await search.getByRole('img', { name: stockLabel }).count(), 1);
      assert.equal(await search.getByRole('img', { name: tokenLabel }).count(), 1);
      if (width === 390) {
        for (const badge of [stockBadge, tokenBadge]) {
          assert.ok(await badge.evaluate(element => {
            const title = element.previousElementSibling;
            return title.scrollWidth > title.clientWidth &&
              element.getBoundingClientRect().right <= element.parentElement.getBoundingClientRect().right;
          }), 'a truncated title leaves room for the whole badge');
        }
      }
      await page.getByRole('button', { name: 'Close search' }).click();
      console.log(`Badges and chart verified at ${width}px in the ${orange ? 'orange' : 'green'} theme`);
    }
    await page.close();
  }
} finally {
  await browser.close();
}
