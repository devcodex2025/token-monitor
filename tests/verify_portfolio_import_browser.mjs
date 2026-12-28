import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import WebSocket from 'ws';

async function waitFor(description, check) {
  for (let attempt = 0; attempt < 150; attempt++) {
    const result = await check();
    if (result) return result;
    await sleep(100);
  }
  assert.fail(description);
}

export async function verifyImportInBrowser(origin, cookies, { nvda, aapl, width = 390, theme = 'standard' }) {
  const profile = await mkdtemp(path.join(tmpdir(), 'token-monitor-import-'));
  const chrome = spawn(process.env.TEST_CHROME_PATH, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0',
    `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: 'ignore', windowsHide: true });
  const exited = once(chrome, 'exit');
  let socket;
  let command;
  try {
    const port = await waitFor('Chromium debugging port', async () => {
      const info = await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '');
      return info.split('\n')[0];
    });
    const [tab] = await fetch(`http://127.0.0.1:${port}/json/list`).then(response => response.json());
    socket = new WebSocket(tab.webSocketDebuggerUrl);
    await once(socket, 'open');
    const pending = new Map();
    let serial = 0;
    socket.on('message', buffer => {
      const message = JSON.parse(String(buffer));
      const request = pending.get(message.id);
      if (!request) return;
      pending.delete(message.id);
      if (message.error) request.reject(new Error(message.error.message));
      else request.resolve(message.result);
    });
    command = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++serial;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async expression => {
      const result = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
      return result.result.value;
    };
    const match = (text, expression) => waitFor(text, () => evaluate(expression));
    const button = label => `[...document.querySelectorAll('#json-import button')].find(b => b.textContent.trim() === ${JSON.stringify(label)})`;
    const click = async label => {
      await match(label, `Boolean(${button(label)} && !${button(label)}.disabled)`);
      await evaluate(`${button(label)}.click()`);
    };
    await command('Network.setCookies', { cookies: Array.from(cookies, ([name, value]) => ({ name, value, url: origin })) });
    await command('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 });
    await command('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('tm-theme', ${JSON.stringify(theme)})` });
    await command('Page.navigate', { url: `${origin}/portfolios/stocks#json-import` });
    await match('Default budget is $1,000', "document.querySelector('#portfolio-json-budget')?.value === '1000'");
    await evaluate(`(() => {
      const fetchRequest = window.fetch;
      window.fetch = async (input, init) => {
        if (typeof input === 'string' && input.endsWith('/import')) {
          await new Promise(resolve => { window.continueImportRequest = resolve; });
        }
        return fetchRequest(input, init);
      };
      const readFile = Blob.prototype.text;
      Blob.prototype.text = async function () {
        if (this instanceof File && this.name.startsWith('stocks-')) {
          await new Promise(resolve => { window.continueReadingFile = resolve; });
        }
        return readFile.call(this);
      };
    })()`);
    assert.ok(await evaluate("document.querySelector('#json-import a[download]').href.endsWith('/examples/demo-stocks-example.json')"));
    const select = async (name, item) => {
      const file = path.join(profile, name);
      await writeFile(file, JSON.stringify([item]));
      const { root } = await command('DOM.getDocument');
      const { nodeId } = await command('DOM.querySelector', { nodeId: root.nodeId, selector: '#portfolio-json-file' });
      await command('DOM.setFileInputFiles', { nodeId, files: [file] });
      await match('File-check progress', "Boolean(document.querySelector('#json-import progress[aria-label^=\"Checking files\"]'))");
      await evaluate('window.continueReadingFile()');
      await match(name, `document.querySelector('#json-import [aria-label="Selected files"]')?.textContent.includes(${JSON.stringify(name)})`);
    };

    await select('stocks-partial.json', { mint: nvda, weight: '89.5454' });
    await match('Allocation donut is rendered', "Boolean(document.querySelector('[data-testid=import-allocation-chart] svg path'))");
    await match('File validation remains visible', "Boolean(document.querySelector('#json-import progress[aria-label=\"Selected file checks complete\"]'))");
    await match('Allocation error includes the exact missing weight',
      `(() => {
        const message = document.querySelector('#json-import [role=alert]')?.textContent ?? '';
        return message.includes('Full allocation requires 100%') && message.includes('Add 10.4546% to reach 100%.');
      })()`);
    assert.match(await evaluate("document.querySelector('#json-import dl').textContent"), /89\.5454%.*\$104\.55/);
    assert.equal(await evaluate(`${button('Review allocation')}.disabled`), false);
    await select('stocks-invalid.json', { mint: 'invalid mint', weight: '5' });
    await click('Review allocation');
    await match('Partial review progress', "Boolean(document.querySelector('#json-import progress[aria-label^=\"Checking assets\"]'))");
    await evaluate('window.continueImportRequest()');
    await match('Partial review offers explicit confirmation', `Boolean(${button('Import available positions')})`);
    await match('Partial review shows skipped row', "document.querySelector('#json-import [role=alert]')?.textContent.includes('Row 2')");
    await evaluate("document.querySelector('#json-import button[aria-label=\"Remove stocks-invalid.json\"]').click()");
    await select('stocks-over.json', { mint: aapl, weight: '20' });
    await match('Allocation error includes the exact excess weight',
      "document.querySelector('#json-import [role=alert]')?.textContent.includes('Allocation exceeds 100% by 9.5454%.')");
    assert.equal(await evaluate(`${button('Review allocation')}.disabled`), true);
    await evaluate("document.querySelector('#json-import button[aria-label=\"Remove stocks-over.json\"]').click()");
    await evaluate("document.querySelector('#json-import button[aria-label=\"Remove stocks-partial.json\"]').click()");
    await select('stocks-one.json', { mint: nvda, weight: '60' });
    assert.equal(await evaluate(`${button('Review allocation')}.disabled`), false);
    assert.match(await evaluate("document.querySelector('#json-import dl').textContent"), /60%.*\$400/);
    await select('stocks-two.json', { mint: aapl, weight: '40' });
    await click('Review allocation');
    await match('Review progress', "Boolean(document.querySelector('#json-import progress[aria-label^=\"Checking assets\"]'))");
    await evaluate('window.continueImportRequest()');
    await match('First allocation preview', "document.querySelector('#json-import tbody')?.textContent.includes('600')");
    await evaluate(`(() => {
      const input = document.querySelector('#portfolio-json-budget');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '500');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await match('Budget edit invalidates the preview', "!document.querySelector('#json-import table')");
    await click('Review allocation');
    await match('Review progress after editing the budget', "Boolean(document.querySelector('#json-import progress[aria-label^=\"Checking assets\"]'))");
    await evaluate('window.continueImportRequest()');
    await match('Preview lists both calculated positions',
      "[...document.querySelectorAll('#json-import tbody tr')].map(row => [...row.cells].map(cell => cell.textContent)).flat().join('|') === 'NVDA|60%|$8|$300|37.5|AAPL|40%|$200|$200|1'");
    assert.match(await evaluate("document.querySelector('#json-import dl').textContent"), /100%.*\$0\.00/);
    assert.equal(await evaluate(`(async () => {
      const { portfolios } = await fetch('/api/demo-portfolios').then(r => r.json());
      const { trades } = await fetch('/api/demo-portfolios/' + portfolios[0].id + '/trades').then(r => r.json());
      return trades.length;
    })()`), 0);
    await click('Import into demo portfolio');
    await match('Saving progress', "Boolean(document.querySelector('#json-import progress[aria-label^=\"Saving\"]'))");
    await evaluate('window.continueImportRequest()');
    await match('Import success', "document.querySelector('#json-import')?.textContent.includes('Portfolio imported successfully')");
    assert.ok(await evaluate("document.querySelector('#json-import')?.textContent.includes('2 simulated buys were added')"));
    const holdings = "document.querySelector('#json-import a[href=\"#demo-portfolio-holdings\"]')";
    await evaluate(`${holdings}.click()`);
    await match('Holdings link opens the positions section', "location.hash === '#demo-portfolio-holdings'");
    await match('Holdings update after import', "document.querySelector('#demo-portfolio-holdings table')?.textContent.includes('NVDA')");
    assert.ok(await evaluate("document.querySelector('#json-import')?.textContent.includes('Portfolio imported successfully')"), 'receipt survives holdings refresh');
    assert.equal(await evaluate("document.querySelector('#portfolio-json-budget')?.value"), '500', 'budget survives holdings refresh');
    assert.equal(await evaluate('document.documentElement.scrollWidth > innerWidth'), false, 'no page overflow');
    await select('stocks-partial-confirm.json', { mint: nvda, weight: '50' });
    await select('stocks-excluded-confirm.json', { mint: 'invalid mint', weight: '20' });
    await click('Review allocation');
    await match('Partial confirmation preview prepares quotes', "Boolean(document.querySelector('#json-import progress[aria-label^=\"Checking assets\"]'))");
    await evaluate('window.continueImportRequest()');
    await click('Import available positions');
    await match('Partial confirmation saves positions', "Boolean(document.querySelector('#json-import progress[aria-label^=\"Saving\"]'))");
    await evaluate('window.continueImportRequest()');
    await match('Partial success retains the skipped rows and cash balance', `(() => {
      const text = document.querySelector('#json-import')?.textContent ?? '';
      return text.includes('Available positions imported') && text.includes('250.00 of this budget stayed in cash')
        && text.includes('Row 2') && text.includes('Mint must be a Solana token address');
    })()`);
  } catch (error) {
    if (command) {
      const diagnostic = await command('Runtime.evaluate', {
        expression: `JSON.stringify({ importText: document.querySelector('#json-import')?.textContent?.slice(-2500), pageText: document.body.innerText.slice(-1200) })`, returnByValue: true,
      }).catch(() => null);
      console.error('Browser import state:', diagnostic?.result?.value);
    }
    console.error('Browser import verification failed:', error);
    throw error;
  } finally {
    if (command) await Promise.race([command('Browser.close').catch(() => {}), sleep(1000)]);
    socket?.close();
    if (chrome.exitCode === null) chrome.kill();
    await Promise.race([exited, sleep(2000)]);
    await rm(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 250 });
  }
}
