import assert from 'node:assert/strict';
import nacl from 'tweetnacl';
import bs58 from 'bs58';
import fs from 'node:fs';
import WebSocket from 'ws';

const target = await fetch('http://127.0.0.1:9224/json/new?about:blank', { method: 'PUT' }).then((r) => r.json());
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { socket.on('open', resolve); socket.on('error', reject); });
let id = 0; const pending = new Map(); const exceptions = [];
socket.on('message', (buffer) => { const message = JSON.parse(String(buffer)); if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails.text); if (message.id) { const item = pending.get(message.id); pending.delete(message.id); if (message.error) item.reject(new Error(message.error.message)); else item.resolve(message.result); } });
const command = (method, params = {}) => new Promise((resolve, reject) => { const serial = ++id; pending.set(serial, { resolve, reject }); socket.send(JSON.stringify({ id: serial, method, params })); });
const evaluate = async (expression) => (await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
await command('Page.enable'); await command('Runtime.enable');
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function navigate(path) { await command('Page.navigate', { url: `http://127.0.0.1:3100${path}` }); await delay(2000); }
try {
  async function walletLogin() {
    const key = nacl.sign.keyPair();
    const address = bs58.encode(key.publicKey);
    const challenge = await evaluate(`fetch('/api/auth/wallet-challenge',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({address:'${address}'})}).then(r=>r.json())`);
    const signature = bs58.encode(nacl.sign.detached(new TextEncoder().encode(challenge.message), key.secretKey));
    const fields = JSON.stringify({address, nonce:challenge.nonce, signature, json:'true'});
    assert.equal(await evaluate(`(async () => {
      const {csrfToken} = await fetch('/api/auth/csrf').then(r=>r.json());
      await fetch('/api/auth/callback/wallet',{method:'POST',body:new URLSearchParams({...${fields},csrfToken})});
      return !!(await fetch('/api/auth/session').then(r=>r.json())).user?.id;
    })()`),true);
  }
  async function walletLogout() {
    await evaluate(`(async () => {
      const {csrfToken} = await fetch('/api/auth/csrf').then(r=>r.json());
      await fetch('/api/auth/signout',{method:'POST',body:new URLSearchParams({csrfToken,json:'true'})});
    })()`);
  }
  if (process.env.TEST_PAPER_UI === '1') {
    const mint = 'So11111111111111111111111111111111111111112';
    const fill = async (selector, value) => {
      const changed = await evaluate(`(() => {
        const input = document.querySelector(${JSON.stringify(selector)});
        if (!input) return false;
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set.call(input, ${JSON.stringify(value)});
        input.dispatchEvent(new Event(input.tagName === 'SELECT' ? 'change' : 'input', {bubbles:true}));
        return true;
      })()`);
      assert.equal(changed, true, selector);
    };
    const confirmations = [];
    socket.on('message', buffer => {
      const event = JSON.parse(String(buffer));
      if (event.method !== 'Page.javascriptDialogOpening') return;
      const paper = event.params.type === 'confirm' && event.params.message.startsWith('Confirm paper ') &&
        event.params.message.includes('no real trade will be placed');
      if (paper) confirmations.push(event.params.message.split(' ')[2]);
      void command('Page.handleJavaScriptDialog', {accept: paper});
    });
    for (const width of [390, 1365]) {
      await command('Emulation.setDeviceMetricsOverride', {width, height: 900, deviceScaleFactor: 1, mobile: width === 390});
      await navigate('/account');
      await walletLogin();
      await navigate('/alerts');
      await waitText('No alerts yet');
      await fill('input[aria-label="Solana token mint"]', mint);
      await fill('input[type=number][step=any]', '1');
      await click('Create alert');
      await waitText(' · observed ');
      await navigate('/alerts');
      await waitText(' · observed ');
      assert.equal(await evaluate('document.documentElement.scrollWidth > innerWidth'), false, 'alert event overflow ' + width);
      await click('Remove');
      await waitText('No alerts yet');
      await navigate('/portfolios/crypto');
      await waitText('Create demo portfolio');
      await click('Create demo portfolio');
      await waitText('Simulated trade');
      for (const [side, action] of [['Buy','Simulate Buy'], ['Sell','Simulate Sell'], ['Buy','Create paper order']]) {
        await click(side);
        await fill('select[aria-label="Asset"] + label input', mint);
        await waitText('Latest quote $');
        await fill('#paper-quantity', '0.1');
        if (action === 'Create paper order') {
          await fill('select:has(option[value=limit])', 'limit');
          await fill('input[type=number][step=any]', '1');
        }
        const start = await evaluate('performance.timeOrigin');
        await click(action);
        for (let i = 0; i < 150; i++) {
          await delay(200);
          const current = await evaluate('performance.timeOrigin').catch(() => null);
          if (current && current !== start) break;
        }
        assert.notEqual(await evaluate('performance.timeOrigin'), start, 'Expected reload after ' + action);
        await waitText('Simulated trade');
        assert.equal(await evaluate('document.documentElement.scrollWidth > innerWidth'), false, action + ' overflow ' + width);
      }
      await waitText('Cancel order');
      await click('Cancel order');
      await waitText('No pending orders.');
      assert.deepEqual(confirmations.splice(0), ['buy', 'sell', 'buy']);
      const sides = await evaluate(`(async () => {
        const { portfolios } = await fetch('/api/demo-portfolios').then(r => r.json());
        const { trades } = await fetch('/api/demo-portfolios/' + portfolios[0].id + '/trades').then(r => r.json());
        return trades.map(trade => trade.side);
      })()`);
      assert.deepEqual(sides.sort(), ['buy','sell']);
      await walletLogout();
      console.log('Stored price event, paper buy, sale and limit cancellation passed', width);
    }
  }
  if (process.env.TEST_LIVE_RADAR === '1') {
    for (const width of [390, 1365]) {
      await command('Emulation.setDeviceMetricsOverride', {width, height: 900, deviceScaleFactor: 1, mobile: width < 600});
      await navigate('/#early-radar');
      await waitText('Assembled');
      const strict = await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.innerText.includes('Strict Signals'))?.innerText");
      assert.match(strict, /Strict Signals \([1-9]\d*\)/, 'requires a current positive signal');
      await waitText('Monitor Live');
      assert.equal(await evaluate('document.documentElement.scrollWidth > innerWidth'), false, 'positive signal overflow ' + width);
      await click(strict);
      await waitText('All Evaluated');
      await click('Monitor Live');
      await waitText('Start Monitoring');
      assert.equal(await evaluate('location.hash'), '', 'monitor should clear the radar hash');
      assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Start Monitoring').disabled"), false);
      await evaluate('history.back()');
      await waitText('Assembled');
      assert.equal(await evaluate('location.hash'), '#early-radar');
      await evaluate('history.forward()');
      await waitText('Start Monitoring');
      console.log('Live radar, candidates and token handoff passed', width, strict);
    }
  }
  if (process.env.TEST_LIVE_MONITOR === '1') {
    await navigate('/');
    await evaluate("localStorage.setItem('lastTokenAddress','So11111111111111111111111111111111111111112')");
    for (const width of [390, 1365]) {
      await command('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 });
      await navigate('/');
      await click('Start Monitoring');
      await waitText('Subscription unavailable');
      await waitText('Last data received');
      await waitText('history · polling 10s');
      assert.equal(await evaluate('document.documentElement.scrollWidth > innerWidth'), false, 'monitor overflow ' + width);
      const requests = () => evaluate("performance.getEntriesByType('resource').filter(r => r.name.endsWith('/api/transactions')).length");
      if (width === 390) {
        await delay(14000);
        assert.ok(await requests() >= 2, 'monitor should refresh the latest page');
      }
      await click('Stop Monitoring');
      await waitText('Inactive');
      const stopped = await requests();
      await delay(11000);
      assert.equal(await requests(), stopped, 'monitor should stop refreshing');
      await navigate('/#wallet-radar');
      await waitText('Wallet Scanner');
      await click('Wallet Scanner');
      await waitText('Demo Wallet');
      await click('Demo Wallet');
      for (const tab of ['Balances', 'Trades', 'Transfers', 'PnL']) {
        await waitText(tab);
        await click(tab);
        await delay(350);
        await waitText('Latest page fetched');
        assert.equal(await evaluate('document.documentElement.scrollWidth > innerWidth'), false, tab + ' overflow ' + width);
      }
      console.log('Live polling and wallet profile passed', width);
    }
  }
  for (const [width, height] of [[390, 844], [1365, 900]]) {
    await command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
    await navigate('/alerts');
    const text = await evaluate('document.body.innerText');
    assert.match(text, /Price alerts/); assert.match(text, /while this page is open/);
    const overflow = await evaluate('document.documentElement.scrollWidth > innerWidth');
    assert.equal(overflow, false, `alerts page overflows viewport ${width}`);
    if (width === 390) {
      assert.equal(await evaluate("!!document.querySelector('nav[aria-label=\"Mobile navigation\"]')"), true);
      const screenshot = await command('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync('/tmp/token-monitor-alerts-mobile.png', Buffer.from(screenshot.data, 'base64'));
    }
    await navigate('/watchlist');
    assert.match(await evaluate('document.body.innerText'), /My Watchlists/);
    assert.equal(await evaluate('document.documentElement.scrollWidth > innerWidth'), false, `watchlist page overflows viewport ${width}`);
    await navigate('/account');
    assert.match(await evaluate('document.body.innerText'), /Guest dashboard/);
    await evaluate("Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === 'Sign In').click()");
    await delay(1200);
    assert.equal(await evaluate("!!document.querySelector('[role=dialog]')"), true);
    assert.equal(await evaluate("document.querySelector('[role=dialog]').contains(document.activeElement)"), true);
    await command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await delay(100);
    assert.equal(await evaluate("!!document.querySelector('[role=dialog]')"), false);
    await navigate('/analytics/narratives');
    await waitText('Narratives');
    assert.match(await evaluate('document.querySelector("main").innerText'), /Solana tokens grouped by CoinGecko category/);
    assert.equal(await evaluate('document.documentElement.scrollWidth > innerWidth'), false, 'narratives overflow ' + width);
  }
  const injection = await command('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    const original = window.fetch.bind(window);
    const assets = Array.from({length: 5}, (_, index) => ({ mintAddress: 'mint-' + index, tokenTicker: 'T' + index, companyName: 'Asset ' + index, issuer: { name: 'Issuer' }, tokenPriceUsd: 1, liquidityUsd: 100, volume24hUsd: 10 }));
    const json = (data, status=200) => Promise.resolve(new Response(JSON.stringify(data), {status,headers:{'content-type':'application/json'}}));
    window.fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.startsWith('/api/cg/early-radar')) return url.includes('refresh=1') ? json({signals:[],candidates:[],meta:{generatedAt:Date.now(),dataSource:'fixture',scannedPools:0,corridorPools:0,evaluatedPools:0}}) : json({error:'Radar rate limited'},429);
      if (url.startsWith('/api/cg/wallet-')) return json({error:'Wallet provider unavailable'},503);
      if (url.startsWith('/api/analytics/discovery')) return json({candidates:[]});
      if (url.includes('/api/stocks/alerts/evaluate')) return Promise.resolve(new Response(JSON.stringify({error:'CoinGecko rate limit reached; retry later.', events:[]}), {status:429, headers:{'content-type':'application/json'}}));
      if (url.endsWith('/api/stocks/alerts')) return Promise.resolve(new Response(JSON.stringify({alerts:[], events:[]}), {status:200, headers:{'content-type':'application/json'}}));
      if (url.startsWith('/api/stocks/compare?')) { const ids = new URL(url, location.origin).searchParams.get('mints').split(','); return Promise.resolve(new Response(JSON.stringify({assets:assets.filter(asset => ids.includes(asset.mintAddress)), checkedAt:Date.now()}), {status:200, headers:{'content-type':'application/json'}})); }
      if (url.startsWith('/api/stocks?')) return Promise.resolve(new Response(JSON.stringify({data:assets}), {status:200, headers:{'content-type':'application/json'}}));
      return original(input, init);
    };
  })();` });
  await navigate('/alerts');
  assert.match(await evaluate('document.body.innerText'), /CoinGecko rate limit reached/);
  assert.match(await evaluate('document.body.innerText'), /No alerts yet/);
  await navigate('/stocks/compare');
  await evaluate("document.querySelectorAll('input[type=checkbox]')[0].click(); document.querySelectorAll('input[type=checkbox]')[1].click()");
  await delay(200);
  assert.match(await evaluate('document.body.innerText'), /Selected 2\/4/);
  await evaluate("Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Compare selected assets')).click()");
  await delay(500);
  assert.equal(await evaluate('document.querySelectorAll("tbody tr").length'), 2);
  async function waitText(value) {
    for (let i = 0; i < 120; i++) {
      if (await evaluate(`document.body?.innerText.includes(${JSON.stringify(value)})`)) return;
      await delay(200);
    }
    throw new Error('Missing text ' + value + ' on ' + await evaluate('location.pathname + location.hash'));
  }
  async function click(label) { await evaluate(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === ${JSON.stringify(label)}).click()`); }
  for (const width of [390, 1365]) {
    await command('Emulation.setDeviceMetricsOverride', {width, height: 900, deviceScaleFactor: 1, mobile: width === 390});
    await navigate('/reports');
    await waitText('Check coverage');
    await evaluate("document.querySelector('input[name=mint]').value='11111111111111111111111111111111'");
    await click('Check coverage');
    await waitText('Insufficient coverage');
    assert.equal(await evaluate('document.documentElement.scrollWidth > innerWidth'), false, 'report overflow ' + width);
    await navigate('/#early-radar');
    await waitText('Radar rate limited');
    await click('Retry');
    await waitText('No candidate pools found');
    assert.equal(await evaluate('document.documentElement.scrollWidth > innerWidth'), false, 'early radar overflow ' + width);
    await navigate('/#wallet-radar');
    await waitText('Wallet Scanner');
    await click('Wallet Scanner');
    await waitText('Active Trader');
    await click('Active Trader');
    await waitText('Wallet provider unavailable');
    assert.equal(await evaluate('document.documentElement.scrollWidth > innerWidth'), false, 'wallet overflow ' + width);

    await navigate('/watchlist');
    await waitText('No favorites yet');
    await evaluate(`(() => {
      const fill = (label, value) => {
        const input = document.querySelector('input[aria-label="' + label + '"]');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);
        input.dispatchEvent(new Event('input',{bubbles:true}));
      };
      fill('Mint or asset ID', 'So11111111111111111111111111111111111111112');
      fill('Optional note', 'Guest note for sync');
    })()`);
    await click('Add to Favorites');
    await waitText('Guest note for sync');
    // Sign a fresh challenge in this test process. The private key stays out of the browser.
    await walletLogin();
    await navigate('/account');
    await waitText('Signed in as');
    for (let i = 0; i < 50; i++) {
      if (await evaluate(`Array.from(document.querySelectorAll('section div')).some(el => el.textContent === 'Synced favorites1')`)) break;
      await delay(100);
    }
    assert.equal(await evaluate(`Array.from(document.querySelectorAll('section div')).some(el => el.textContent === 'Synced favorites1')`), true, 'Guest merge updates dashboard');
    assert.equal(await evaluate("localStorage.getItem('tm_guest_watchlist_v1')"), null);
    await navigate('/watchlist');
    await waitText('Guest note for sync');
    assert.equal(await evaluate("fetch('/api/watchlist').then(r=>r.json()).then(p=>p.items.length)"), 1);
    assert.equal(await evaluate('document.documentElement.scrollWidth > innerWidth'), false, 'watchlist overflow ' + width);
    await click('Remove');
    await waitText('No favorites yet');
    await navigate('/portfolios/crypto');
    await waitText('Create demo portfolio');
    assert.equal(await evaluate("fetch('/api/demo-portfolios').then(r=>r.json()).then(p=>p.portfolios.length)"), 0);
    await evaluate("var capital=document.querySelector('#capital'); capital.value='5000'; capital.dispatchEvent(new Event('change',{bubbles:true}))");
    await click('Create demo portfolio');
    await waitText('Simulated trade');
    assert.equal(await evaluate("fetch('/api/demo-portfolios').then(r=>r.json()).then(p=>String(p.portfolios[0].initialCapitalCents))"), '500000');
    assert.deepEqual(await evaluate("Array.from(document.querySelector('option[value=market]').parentElement.options,o=>o.value)"), ['market','limit','stop_loss','take_profit']);
    assert.equal(await evaluate('document.documentElement.scrollWidth > innerWidth'), false, 'portfolio overflow ' + width);
    await navigate('/portfolios/stocks');
    await waitText('Create demo portfolio');
    await click('Create demo portfolio');
    await waitText('Simulated trade');
    for (let i=0; i<20 && !await evaluate("!!document.querySelector('option[value=mint-0]')"); i++) await delay(100);
    assert.equal(await evaluate("document.querySelector('option[value=mint-0]')?.textContent"), 'Asset 0 (T0)');
    assert.equal(await evaluate("fetch('/api/demo-portfolios').then(r=>r.json()).then(p=>p.portfolios.length)"), 2);
    await walletLogout();
    console.log('Radar failures, empty retry, signed portfolio creation and order controls passed at', width);
  }
  await command('Page.removeScriptToEvaluateOnNewDocument', { identifier: injection.identifier });
  assert.deepEqual(exceptions, []);
  console.log('Mobile and desktop browser checks passed: alerts, watchlist, account, navigation, dialog and unavailable state');
} finally { socket.close(); await fetch(`http://127.0.0.1:9224/json/close/${target.id}`); }
