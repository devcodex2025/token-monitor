import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import bs58 from 'bs58';

const root = fileURLToPath(new URL('../', import.meta.url));
const bundled = await build({ absWorkingDir: root, bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic',
  tsconfig: path.join(root, 'tsconfig.json'), define: { 'process.env.NODE_ENV': '"production"' },
  stdin: { resolveDir: root, loader: 'tsx', contents: `
    import React,{useState} from 'react'; import {createRoot} from 'react-dom/client';
    import {FeeAccountSetupPanel} from './components/FeeAccountSetup';
    import {mockFeeSetup} from './tests/fixtures/feeSetupWallet';
    import {SWAP_FEE_AUTHORITY} from './lib/jupiterFeePolicy';
    import {prepareOperatorSetup} from './lib/feeAccountSetupFlow';
    const fixture=mockFeeSetup(window.__mode);window.__calls=fixture.calls;
    if(window.__mode==='receipt-race')fixture.rpc.getSignatureStatuses=()=>new Promise(resolve=>{window.__resolveOldReceipt=()=>resolve({value:[{err:'offline-failed',confirmationStatus:'confirmed'}]})});
    if(['expired','expired-ready','unexpired'].includes(window.__mode)){
      fixture.rpc.getSignatureStatuses=async()=>({value:[null]});
      fixture.rpc.getBlockHeight=async commitment=>{if(commitment!=='finalized')throw Error('Recovery must use finalized height');return window.__mode==='unexpired'?1000:1001};
      if(window.__mode==='expired-ready')fixture.markReady();
    }
    if(localStorage.getItem('offline-accounts-ready'))fixture.markReady();
    const send=fixture.rpc.sendRawTransaction;fixture.rpc.sendRawTransaction=async(...args)=>{if(window.__mode==='pending')localStorage.setItem('offline-accounts-ready','1');return send(...args)};
    window.__debugPrepare=async()=>{try{return await prepareOperatorSetup(fixture.rpc,{wallet:()=>SWAP_FEE_AUTHORITY,isCurrent:()=>true})}catch(error){return {message:error.message,stack:error.stack}}};
    function App(){ const [wallet,setWallet]=useState(SWAP_FEE_AUTHORITY); window.__switchWallet=()=>setWallet(undefined);
      return <FeeAccountSetupPanel status={window.__mode==='unauth'?'unauthenticated':'authenticated'} sessionId="offline-user" wallet={wallet}
        rpc={fixture.rpc} supportsV0={window.__mode!=='legacy'} connect={()=>{}} sign={fixture.sign}/>; }
    createRoot(document.getElementById('root')).render(<App/>);
  ` }, plugins: [{ name: 'unused-provider-hooks', setup(builder) {
    builder.onResolve({ filter: /^(next-auth\/react|@solana\/wallet-adapter-react|@solana\/wallet-adapter-react-ui)$/ }, args => ({ path: args.path, namespace: 'fixture-hooks' }));
    builder.onLoad({ filter: /.*/, namespace: 'fixture-hooks' }, () => ({ contents: 'export function useSession(){throw Error("Unused wrapper")} export function useConnection(){throw Error("Unused wrapper")} export function useWallet(){throw Error("Unused wrapper")} export function useWalletModal(){throw Error("Unused wrapper")}', loader: 'js' }));
  } }] });
const js = bundled.outputFiles[0].text;
const css = (await Promise.all(['commerce.css', 'orange.css'].map(file => readFile(path.join(root, 'app', file), 'utf8')))).join('\n');
const browser = await chromium.launch({ executablePath: process.env.TEST_CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
let cases = 0;
try {
  for (const width of [390, 1365]) for (const theme of ['standard', 'orange']) {
    for (const mode of ['success', 'simulation-error', 'wrong-network', 'reject', 'pending', 'switch', 'storage', 'unauth', 'legacy', 'receipt-race', 'corrupt-receipt', 'expired', 'expired-ready', 'unexpired']) {
      const context = await browser.newContext({ viewport: { width, height: 900 } });
      const page = await context.newPage(); const errors = [];
      page.setDefaultTimeout(5000);
      page.on('pageerror', error => errors.push(error.message));
      if (mode === 'storage') await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new Error('Offline storage fixture'); }; });
      const receiptKey='tm-fee-setup:kUMEKAPv1rd2TtnxsJrTvtZ6LDdjK7bmKFF8HzwYi95';
      const oldReceipt={signature:bs58.encode(new Uint8Array(64).fill(2)),blockhash:bs58.encode(new Uint8Array(32).fill(7)),lastValidBlockHeight:1000,payer:receiptKey.split(':')[1]};
      if(['receipt-race','corrupt-receipt','expired','expired-ready','unexpired'].includes(mode))await page.addInitScript(({key,raw})=>localStorage.setItem(key,raw),{key:receiptKey,raw:JSON.stringify(mode==='corrupt-receipt'?{signature:{}}:oldReceipt)});
      await context.route('**/*', route => route.request().url() === 'https://setup.test/'
        ? route.fulfill({ contentType: 'text/html', body: `<!doctype html><html data-theme="${theme}"><head><style>body{margin:0;background:#101013;font-family:system-ui}button,a{font:inherit}${css}</style></head><body><main class="tm-page"><h1>Fee account setup</h1><div id="root"></div></main><script>window.__mode=${JSON.stringify(mode)}</script><script>${js.replaceAll('</script', '<\\/script')}</script></body></html>` })
        : route.abort());
      await page.goto('https://setup.test/');
      if(['expired','expired-ready','unexpired'].includes(mode)){
        await page.getByRole('button',{name:'Check confirmation'}).click();
        await page.getByText(mode==='expired'?/stored transaction expired/:mode==='expired-ready'?/verified by account state/:/Confirmation is still unknown/).waitFor();
        const stored=await page.evaluate(key=>localStorage.getItem(key),receiptKey);
        assert.equal(stored===null,mode!=='unexpired');
        assert.equal(await page.getByRole('button',{name:'Prepare and simulate'}).count(),mode==='expired'?1:0);
        const calls=await page.evaluate(()=>window.__calls);
        assert.equal(calls.some(call=>['sign','send','simulate'].includes(call)),false);
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
        assert.deepEqual(errors,[]);cases++;await context.close();continue;
      }
      if(mode==='corrupt-receipt'){
        await page.getByRole('alert').waitFor();
        assert.equal(await page.getByRole('button',{name:'Prepare and simulate'}).isEnabled(),false);
        assert.deepEqual(errors,[]);assert.deepEqual(await page.evaluate(()=>window.__calls),[]);
        assert.equal(await page.evaluate(key=>localStorage.getItem(key),receiptKey),JSON.stringify({signature:{}}));
        cases++;await context.close();continue;
      }
      if(mode==='receipt-race'){
        await page.getByRole('button',{name:'Check confirmation'}).click();
        await page.waitForFunction(()=>typeof window.__resolveOldReceipt==='function');
        const other=await context.newPage();await other.goto('https://setup.test/');
        const held=await other.evaluate(key=>navigator.locks.request(key,{ifAvailable:true},lock=>lock===null),receiptKey);
        assert.equal(held,true,'confirmation must hold the same lock as submission');
        const newer={...oldReceipt,signature:bs58.encode(new Uint8Array(64).fill(3))};
        await other.evaluate(({key,receipt})=>localStorage.setItem(key,JSON.stringify(receipt)),{key:receiptKey,receipt:newer});
        await page.evaluate(()=>window.__resolveOldReceipt());
        await page.getByText(/receipt changed|another tab/i).waitFor();
        assert.deepEqual(JSON.parse(await other.evaluate(key=>localStorage.getItem(key),receiptKey)),newer);
        assert.equal(await page.evaluate(()=>window.__calls.includes('send')),false);
        assert.deepEqual(errors,[]);cases++;await context.close();continue;
      }
      if (['unauth', 'legacy'].includes(mode)) {
        await page.getByText(mode === 'unauth' ? 'Sign in to continue' : 'This wallet must support signing v0 transactions.', { exact: true }).waitFor();
        assert.equal(await page.getByRole('button', { name: 'Prepare and simulate' }).count(), 0);
        assert.deepEqual(await page.evaluate(() => window.__calls), []);
        assert.deepEqual(errors, []); cases++; await context.close(); continue;
      }
      let historyCalls = [];
      const prepare = page.getByRole('button', { name: 'Prepare and simulate', exact: true });
      await prepare.waitFor(); await prepare.focus();
      assert.notEqual(await prepare.evaluate(button => getComputedStyle(button).outlineStyle), 'none');
      await prepare.click();
      if (['simulation-error', 'wrong-network', 'storage'].includes(mode)) {
        await page.getByRole('alert').waitFor();
        assert.equal(await page.evaluate(() => window.__calls.includes('sign')), false);
      } else {
        try { await page.getByText('0.001605000 SOL', { exact: true }).waitFor(); }
        catch { throw new Error(JSON.stringify({ mode, width, theme, text: await page.locator('body').innerText(), errors, calls: await page.evaluate(() => window.__calls), diagnostic: await page.evaluate(() => window.__debugPrepare()) })); }
        if (mode === 'switch') {
          await page.evaluate(() => window.__switchWallet());
          await page.getByRole('button', { name: 'Connect recipient wallet' }).waitFor();
          assert.equal(await page.getByRole('button', { name: 'Confirm mainnet setup in wallet' }).count(), 0);
        } else {
          await page.getByRole('button', { name: 'Confirm mainnet setup in wallet', exact: true }).dblclick();
          if (mode === 'success') await page.getByText(/Both fee accounts are verified/).waitFor();
          else if (mode === 'pending') {
            await page.getByText(/Confirmation is not yet known/).waitFor();
            historyCalls = await page.evaluate(() => window.__calls);
            await page.reload();
            await page.getByRole('button', { name: 'Check confirmation' }).waitFor();
            assert.equal(await page.getByRole('button', { name: 'Prepare and simulate' }).count(), 0);
            assert.equal(await page.evaluate(() => window.__calls.includes('send')), false);
            await page.getByRole('button', { name: 'Check confirmation' }).click();
            await page.getByText('Both fee accounts are verified.', { exact: true }).waitFor();
          } else await page.getByRole('alert').waitFor();
        }
      }
      const calls = [...historyCalls, ...await page.evaluate(() => window.__calls)];
      assert.equal(calls.filter(call => call === 'sign').length, ['success', 'pending', 'reject'].includes(mode) ? 1 : 0);
      assert.equal(calls.filter(call => call === 'send').length, ['success', 'pending'].includes(mode) ? 1 : 0);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      assert.deepEqual(errors, []);
      cases++; await context.close();
    }
  }
} finally { await browser.close(); }
console.log(`Operator component browser fixtures passed:${cases}cases,390/1365,both themes,zero real wallet/RPC calls.`);
