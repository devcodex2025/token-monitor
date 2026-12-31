import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const rows = [
  ['Watched tokens', '10', '50', '200'],
  ['Watched tokenized stocks', '10', '50', '200'],
  ['Open positions per demo portfolio', '10', '50', '200'],
  ['Batch JSON import into demo portfolios', 'Not included', 'Not included', 'Up to 50 assets per import'],
  ['Token Discovery and Early Radar'],
  ['Token analytics and comparisons'],
  ['Live Monitor', 'Own Helius key', 'Shared or own Helius key', 'Shared or own Helius key'],
  ['Wallet Radar'],
  ['Smart Money directory and wallet follows'],
  ['Tokenized stock research'],
  ['Solana Portfolio Tracker'],
  ['In-app price alerts', ...Array(3).fill('Up to 100 saved rules')],
  ['Crypto and tokenized stock demo portfolios'],
  ['Simulated market and pending orders'],
  ['Demo portfolio history, analytics and CSV export'],
  ['Public signal reports and CSV export'],
];

export async function verifyPricingBrowser(origin, profiles, walletBytes) {
  const browser = await chromium.launch({ executablePath: process.env.TEST_CHROME_PATH, headless: true });
  const captures = process.env.TEST_CAPTURE_DIR;
  try {
    if (captures) await mkdir(captures, { recursive: true });
    for (const width of [390, 1365]) {
      for (const theme of ['standard', 'orange']) {
        for (const profile of ['guest', 'free', 'standard', 'premium', 'legacy']) {
          const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
          try {
            const page = await context.newPage();
            const errors = [];
            page.on('pageerror', error => errors.push(error.message));
            page.setDefaultTimeout(12000);
            if (profiles[profile].token) {
              await context.addCookies([{ url: origin, name: 'next-auth.session-token', value: profiles[profile].token }]);
            }
            await context.route('**/*', route => new URL(route.request().url()).origin === origin
              ? route.continue() : route.abort());
            await context.addInitScript(({ theme, walletBytes }) => {
              localStorage.setItem('tm-theme', theme);
              const solana = {
                isPhantom: true, isConnected: true,
                publicKey: { toBytes: () => new Uint8Array(walletBytes) },
                on() {}, off() {},
                signAndSendTransaction(tx) {
                  window.fixtureWalletReview = { instructions: tx.instructions.length, signed: !!tx.signature };
                  throw new Error('Fixture declined payment');
                },
              };
              window.phantom = { solana };
              window.isPhantomInstalled = true;
            }, { theme, walletBytes });
            const response = await page.goto(origin + '/pricing', { waitUntil: 'domcontentloaded' });
            assert.equal(response.status(), 200);
            await page.waitForFunction(theme => document.documentElement.dataset.theme === theme, theme);
            const main = page.getByRole('main').filter({ has: page.getByRole('heading', { name: 'Plans and pricing' }) });
            const free = main.getByRole('article', { name: 'Free', exact: true });
            const standard = main.getByRole('article', { name: 'Standard', exact: true });
            const premium = main.getByRole('article', { name: 'Premium', exact: true });
            const table = main.getByRole('table');
            const comparison = main.getByRole('region', { name: 'Compare plans', exact: true });
            const annual = main.getByRole('button', { name: 'Annual Save 16.67%' });
            const monthly = main.getByRole('button', { name: '30 days', exact: true });
            const cellRow = label => table.getByRole('row').filter({
              has: page.getByRole('rowheader', { name: new RegExp('^' + label) }),
            });
            const cellValues = label => cellRow(label).locator('.tm-cell-value').allTextContents();
            const checkPrices = async (values) => {
              const prices = values.map(value => value + ' USDC');
              if (profile === 'standard') prices[2] = (values[2] - 3.5).toFixed(2) + ' USDC';
              assert.deepEqual(await cellValues('Price'), prices);
              for (const [index, card] of [free, standard, premium].entries()) {
                const price = card.locator('.tm-price');
                assert.equal((await price.innerText()).replace(/\s+/g, ' '), prices[index]);
                assert.ok(await price.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
              }
              const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
              assert.ok(overflow <= 1, 'Page overflow: ' + overflow);
            };

            if (profile === 'guest' || profile === 'free') await standard.getByText('Recommended', { exact: true }).waitFor();
            await main.getByText(/Keep your demo holdings/).waitFor();
            for (const [card, count] of [[free, '10'], [standard, '50'], [premium, '200']]) {
              assert.deepEqual(await card.locator('dd').allTextContents(), Array(3).fill(count));
              assert.equal(await card.getByRole('listitem').count(), 3);
            }
            await free.getByRole('link', { name: /Open watchlist/ }).waitFor();
            assert.equal(await free.getByRole('button').count(), 0);
            assert.equal(await free.getByText(/Save |Annual savings/).count(), 0);
            if (profile === 'guest') {
              const action = standard.getByRole('button', { name: 'Sign in to upgrade' });
              await action.click();
              await page.getByRole('dialog').waitFor();
              await page.getByRole('dialog').getByRole('button', { name: 'Close sign in' }).click();
            } else if (profile === 'free') {
              await standard.getByRole('button', { name: 'Upgrade to Standard' }).click();
              await standard.getByRole('button', { name: 'Connect wallet' }).click();
              await page.getByRole('button', { name: /Phantom/ }).click();
              await standard.getByRole('button', { name: 'Get $TMR quote' }).waitFor();
            } else if (profile === 'premium') {
              await main.getByText(/granted by an administrator/).waitFor();
              assert.equal(await premium.getByRole('button').count(), 0);
              assert.equal(await standard.getByRole('button').count(), 0);
            } else {
              const current = profile === 'standard' ? standard : premium;
              await main.getByText(/Active through/).waitFor();
              await current.getByText('Current plan', { exact: true }).waitFor();
              if (captures) await page.screenshot({ path: resolve(captures, 'plans-' + profile + '-' + width + '-' + theme + '.png') });
              await current.getByRole('button', { name: /Renew/ }).click();
              await current.getByText(/New expiry/).waitFor();
              if (profile === 'standard') {
                await premium.getByRole('button', { name: 'Upgrade to Premium' }).click();
                await premium.getByRole('button', { name: 'Connect wallet' }).click();
                await page.getByRole('button', { name: /Phantom/ }).click();
                await premium.getByRole('button', { name: 'Get $TMR quote' }).click();
                await premium.getByText('8.50 USDC · 8.5 $TMR', { exact: true }).waitFor();
                await premium.getByRole('button', { name: 'Pay 8.5 $TMR' }).waitFor();
                if (captures) await premium.screenshot({ path: resolve(captures, 'upgrade-' + width + '-' + theme + '.png') });
              }
            }

            await checkPrices([0, 7, 12]);
            assert.equal(await cellRow('Annual savings').count(), 0);
            await annual.click();
            await checkPrices([0, 70, 120]);
            assert.deepEqual(await cellValues('Annual savings'),
              ['—', 'Save 14 USDC (16.67%)', 'Save 24 USDC (16.67%)']);
            for (const [card, base, saving, equivalent] of [[standard, 84, 14, '5.83'], [premium, 144, 24, '10.00']]) {
              await card.getByText('12 × 30 days · ' + base + ' USDC', { exact: true }).waitFor();
              const monthlyPrice = profile === 'standard' && card === premium ? '9.71' : equivalent;
              await card.getByText(monthlyPrice + ' USDC / month equivalent', { exact: true }).waitFor();
              await card.getByText('Annual savings · Save ' + saving + ' USDC (16.67%)', { exact: true }).waitFor();
            }

            const jump = main.getByRole('link', { name: /Compare plans/ });
            await jump.focus();
            await page.keyboard.press('Enter');
            assert.equal(new URL(page.url()).hash, '#compare-plans');
            await comparison.getByRole('heading', { name: 'Compare plans' }).waitFor();
            for (const [label, ...values] of rows) {
              assert.deepEqual(await cellValues(label),
                values.length ? values : ['Included', 'Included', 'Included'], label);
            }
            if (width === 390) {
              const scroll = table.locator('..');
              await scroll.focus();
              const left = await cellRow('Watched tokens').getByRole('rowheader').evaluate(el => el.getBoundingClientRect().left);
              await page.keyboard.press('ArrowRight');
              await scroll.evaluate(el => { el.scrollLeft = el.scrollWidth; });
              assert.ok(await scroll.evaluate(el => el.scrollLeft > 0));
              assert.equal(await cellRow('Watched tokens').getByRole('rowheader').evaluate(el => el.getBoundingClientRect().left), left);
              await scroll.evaluate(el => { el.scrollLeft = 0; });
            }
            if (captures && profile === 'guest') {
              const path = resolve(captures, 'pricing-comparison-' + width + '-' + theme + '.png');
              if (width === 390) {
                await comparison.evaluate(el => el.scrollIntoView({ block: 'start' }));
                await page.screenshot({ path });
                await table.locator('..').evaluate(el => { el.scrollLeft = el.scrollWidth; });
                await page.screenshot({ path: path.replace('.png', '-scrolled.png') });
              } else {
                await comparison.screenshot({ path });
              }
            }

            if (profile === 'free') {
              await standard.getByRole('button', { name: 'Upgrade to Standard' }).click();
              await standard.getByRole('button', { name: 'Get $TMR quote' }).click();
              const summary = standard.getByRole('region', { name: 'Order summary' });
              await summary.getByText('Standard · 365 days', { exact: true }).waitFor();
              await summary.getByText('Annual savings · Save 14 USDC (16.67%)').waitFor();
              await summary.getByText('70 USDC · 70 $TMR', { exact: true }).waitFor();
              await summary.getByRole('button', { name: 'Pay 70 $TMR' }).waitFor();
              await summary.getByText('Simulation passed on Solana mainnet.').waitFor();
              await summary.getByRole('button', { name: 'Pay 70 $TMR' }).click();
              await summary.getByText(/Fixture declined payment/).waitFor();
              assert.deepEqual(await page.evaluate(() => window.fixtureWalletReview), { instructions: 3, signed: false });
              assert.equal(await summary.getByRole('button', { name: /Pay .*TMR/ }).count(), 0);
            }
            await monthly.click();
            await checkPrices([0, 7, 12]);
            assert.equal(await cellRow('Annual savings').count(), 0);
            assert.equal(await main.getByRole('region', { name: 'Order summary' }).count(), 0);
            assert.equal(await main.getByRole('button', { name: /Pay .*TMR/ }).count(), 0);
            if (profile === 'free') {
              await standard.getByRole('button', { name: 'Upgrade to Standard' }).click();
              await standard.getByRole('button', { name: 'Get $TMR quote' }).click();
              await standard.getByText('7 USDC · 7 $TMR', { exact: true }).waitFor();
              assert.equal(await standard.getByText(/Annual savings/).count(), 0);
            }
            await annual.click();
            await checkPrices([0, 70, 120]);
            assert.equal(await main.getByRole('region', { name: 'Order summary' }).count(), 0);
            assert.deepEqual(errors, []);

            if (width === 1365 && theme === 'standard') {
              for (const path of ['/tmr', '/account']) {
                assert.equal((await page.goto(origin + path, { waitUntil: 'domcontentloaded' })).status(), 200);
                if (path === '/tmr') {
                  const link = page.getByRole('main').getByRole('link', { name: /Compare plans/ });
                  assert.equal(await link.getAttribute('href'), '/pricing');
                } else if (profile === 'standard' || profile === 'premium') {
                  await page.getByRole('main').getByText(new RegExp('^' + profile + ' plan$', 'i')).waitFor();
                }
              }
            }
            console.log('Pricing Chrome passed', width, theme, profile);
          } finally {
            await context.close();
          }
        }
      }
    }
  } finally {
    await browser.close();
  }
}
