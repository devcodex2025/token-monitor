import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { PublicKey } from '@solana/web3.js';
import { postgres } from '../lib/postgres';
import { localDatabase } from './localDatabase';
import { SMART_MONEY_CANDIDATES } from '../lib/smartMoney';
import { recordRadarSignals, readSignals } from '../lib/signalHistory';
import { captureDueSnapshots } from '../lib/signalWorker';
import { hour, horizons, tolerance, points } from '../lib/signalReport';
import nextConfig from '../next.config.mjs';

const cleanup = await localDatabase();
const server = createServer();
const realFetch = globalThis.fetch;
let app;
try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const origin = 'http://127.0.0.1:' + port;
  Object.assign(process.env, { NEXTAUTH_URL: origin, NEXTAUTH_SECRET: randomUUID(),
    COINGECKO_PRO_API_KEY: 'test', HELIUS_API_KEY: 'test', SOLANA_RPC_URL: 'https://rpc.invalid' });
  for (const name of ['marketWarmup','priceAlert','demoPortfolioOrder','signal']) globalThis['__' + name + 'WorkerStarted'] = true;
  const addr = i => new PublicKey(new Uint8Array(32).fill(i)).toBase58();
  const candles = Array.from({ length:12 }, (_, i) => [1700000000 + i*3600, 1,1,1,1,i < 9 ? 10 : 20]);
  const flow = { buys:20, sells:8, buyers:12, sellers:5 };
  const pools = [1,2,3].map(i => ({
    id: 'solana_' + addr(i), type:'pool', attributes: {
      address: addr(i), name: 'TEST' + i + ' / SOL', reserve_in_usd:'20000',
      base_token_price_usd:'1', volume_usd:{ h24:'5000' }, price_change_percentage:{ h6: i === 2 ? 30 : 5 },
      transactions:{ h1: flow, h6: flow },
    }, relationships:{ base_token:{ data:{ id:'solana_' + addr(10+i) } } },
  }));
  const included = [1,2,3].map(i => ({ type:'token', id:'solana_' + addr(10+i),
    attributes:{ address:addr(10+i), symbol:'TEST' + i, price_usd:'1' } }));
  const pending = globalThis.__cgInFlight;
  pending.get = key => {
    const data = /:(new_pools|trending_pools):/.test(key) ? { data:pools, included }
      : key.includes(':ohlcv:') ? { data:{ attributes:{ ohlcv_list:key.includes(addr(3)) ? [] : candles } } }
      : key.includes(':tokens_multi:') ? { data:included.slice(0,1) } : null;
    if (!data) throw new Error('Unexpected provider request ' + key);
    return Promise.resolve({ data, fetchedAt: Date.now(), expiresAt: Date.now()+60000, cached:false });
  };
  const wallets = SMART_MONEY_CANDIDATES.slice(0,2);
  const addresses = wallets.map(w => w.address);
  globalThis.fetch = async (input, init) => {
    const url = new URL(input.url ?? input);
    if (url.origin === origin) return realFetch(input, init);
    if (url.hostname === 'rpc.invalid') return Response.json({ result:{ value:SMART_MONEY_CANDIDATES.map(() => ({})) } });
    if (url.hostname === 'subglow.io') {
      const w = wallets.find(w => url.pathname.endsWith(w.address));
      if (!w) return new Response('', { status:404 });
      const res = new Response(`<a href="${w.twitterUrl}">${w.address}</a> Kolscan lists this wallet as ${w.kolscanLabel} (@${w.twitterUrl.split('/').pop()} on X)`);
      Object.defineProperty(res, 'url', { value:url.href });
      return res;
    }
    if (url.hostname === 'api.helius.xyz') {
      const userAccount = url.pathname.split('/')[3];
      const tx = (mint, timestamp) => ({ type:'SWAP', timestamp, events:{ swap:{ tokenOutputs:[{ userAccount, mint }] } } });
      return Response.json([tx(addr(11), Math.floor(Date.now()/1000)-10), tx(addr(12)), tx(addr(13),100)]);
    }
    throw new Error('Unexpected external request to ' + url.hostname);
  };
  const { default:next } = await import('next');
  app = next({ dev:false, hostname:'127.0.0.1', port, conf:{ ...nextConfig,
    experimental:{ ...nextConfig.experimental, isrFlushToDisk:false } } });
  await app.prepare();
  server.on('request', app.getRequestHandler());
  const get = async (path, status=200, options) => {
    const response = await realFetch(origin + path, options);
    assert.equal(response.status, status, path + ' returned ' + response.status);
    return response;
  };
  await get('/api/cg/pools/new?page=11',400);
  await get('/api/cg/pools/not-valid/ohlcv',400);
  await get('/api/cg/tokens/multi/invalid',400);
  await get('/api/reports?stage=bad',400);
  await get('/api/reports?id=42',404);
  for (const kind of ['new','trending']) assert.equal((await (await get('/api/cg/pools/'+kind)).json()).data.length,3);
  await get('/api/cg/pools/'+addr(1)+'/ohlcv');
  assert.deepEqual((await (await get('/api/cg/tokens/multi/'+addr(11)+','+addr(12))).json()).missing,[addr(12)]);
  const scan = await (await get('/api/cg/early-radar')).json();
  assert.equal(scan.meta.history,'stored');
  assert.deepEqual(scan.candidates.map(c => c.stage), ['strict','expanded','incomplete']);
  assert.equal(scan.candidates[2].passedCount,3);
  await recordRadarSignals(scan);
  const at = Date.now() - 8*24*hour;
  await recordRadarSignals({ ...scan, meta:{ ...scan.meta, observedAt:at } });
  for (const h of horizons) {
    const now = at + h * hour;
    const load = async pool => ({ data:{ ...pools[0], attributes:{ ...pools[0].attributes, base_token_price_usd:'1.25' } },
      fetchedAt:now + tolerance - 1 });
    await captureDueSnapshots(now, load);
    await captureDueSnapshots(now, load);
  }
  const rows = await readSignals(Date.now());
  assert.equal(rows.length,4);
  const old = rows.find(s => s.observed_at === at && s.stage === 'strict');
  assert.equal(old.snapshots.length,5);
  assert.equal(points(old,Date.now()).at(-1).text,'+25.00%');
  assert.equal(points(rows.find(s => s.observed_at === at && s.stage === 'expanded'),at+hour+tolerance)[1].status,'missed');
  assert.equal((await readSignals(at + hour, 'all',old.id))[0].snapshots.length,0);
  await assert.rejects(postgres.prepare('UPDATE token_monitor.radar_signals SET score=5').run(), /append-only/);
  await assert.rejects(postgres.prepare('DELETE FROM token_monitor.radar_snapshots').run(), /append-only/);
  const list = await (await get('/api/reports?stage=expanded')).json();
  assert.deepEqual(list.counts,{ all:4, strict:2, expanded:2 });
  assert.equal(list.rows.length,2);
  const csv = await (await get('/api/reports?format=csv&id='+old.id)).text();
  assert.match(csv,/168,observed/);
  const path = '/reports/' + old.id + '?at=' + list.asOf;
  const html = await (await get(path)).text();
  assert.match(html,/twitter:card/);
  assert.match(html,/summary_large_image/);
  const image = await get('/api/reports/'+old.id+'/card?at='+list.asOf);
  assert.equal(image.headers.get('content-type'),'image/png');
  assert.ok((await image.arrayBuffer()).byteLength > 5000);
  const overlap = (walletAddresses, status) => get('/api/smart-money/overlaps',status,{
    method:'POST', body:JSON.stringify({ period:'7d', walletAddresses }), headers:{ 'Content-Type':'application/json' } });
  await overlap([addresses[0],addresses[0]],400);
  const result = await (await overlap(addresses,200)).json();
  assert.equal(result.overlaps.length,1);
  assert.deepEqual(result.overlaps[0].wallets,addresses);
  console.log('PostgreSQL, snapshot timing, scoring, HTTP, CSV, X image and overlap checks passed');
  if (process.env.TEST_CHROME_PATH) {
    const { verifyRadarBrowser } = await import('./verify_radar_browser.mjs');
    await verifyRadarBrowser(origin, path, addresses);
  }
  // Exercise the exclusive upper bound, temporary outage and a vanished pool.
  const stamp = Date.now() - hour;
  await recordRadarSignals({ ...scan, candidates:[scan.signals[0]], meta:{ ...scan.meta, observedAt:stamp } });
  const latest = async () => (await readSignals(Date.now())).find(s => s.observed_at === stamp);
  await captureDueSnapshots(Date.now(), async () => ({ data:pools[0], fetchedAt:stamp + hour + tolerance }));
  assert.equal((await latest()).snapshots.length,0);
  const failure = status => async () => { throw { isAxiosError:true, response:{ status } }; };
  await captureDueSnapshots(Date.now(), failure(429));
  assert.equal((await latest()).snapshots.length,0);
  await captureDueSnapshots(Date.now(), failure(404));
  assert.equal((await latest()).snapshots[0].status,'pool_unavailable');
  assert.equal((await latest()).snapshots[0].price_usd,null);
  await postgres.prepare('ALTER TABLE token_monitor.radar_signals RENAME TO unavailable').run();
  await get('/api/reports',503);
  console.log('Radar test suite completed, including unavailable storage');
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
  await app?.close();
  globalThis.fetch = realFetch;
  await cleanup();
}
