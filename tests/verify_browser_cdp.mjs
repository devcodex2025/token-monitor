import assert from 'node:assert/strict';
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
async function navigate(path) { await command('Page.navigate', { url: `http://127.0.0.1:3100${path}` }); await delay(4500); }
try {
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
    assert.match(await evaluate('document.body.innerText'), /Data unavailable/);
  }
  const injection = await command('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    const original = window.fetch.bind(window);
    const assets = Array.from({length: 5}, (_, index) => ({ mintAddress: 'mint-' + index, tokenTicker: 'T' + index, companyName: 'Asset ' + index, issuer: { name: 'Issuer' }, tokenPriceUsd: 1, liquidityUsd: 100, volume24hUsd: 10 }));
    window.fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input.url;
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
  await command('Page.removeScriptToEvaluateOnNewDocument', { identifier: injection.identifier });
  assert.deepEqual(exceptions, []);
  console.log('Mobile and desktop browser checks passed: alerts, watchlist, account, navigation, dialog and unavailable state');
} finally { socket.close(); await fetch(`http://127.0.0.1:9224/json/close/${target.id}`); }
