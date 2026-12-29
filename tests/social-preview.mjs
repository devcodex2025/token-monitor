import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const base = process.env.TM_URL || 'http://localhost:3187';
const html = await (await fetch(base,{headers:{'user-agent':'Twitterbot/1.0'}})).text();
for (const network of ['og','twitter']) {
  assert(html.includes(network+':image" content="https://token-monitor-2.vercel.app/social-card?v=portfolio-2"'));
  assert(html.includes(network+':title" content="Token Monitor | Solana Portfolio Builder &amp; Live Tracker"'));
}
const response = await fetch(base+'/social-card?v=portfolio-2');
assert.equal(response.status,200);
assert.match(response.headers.get('content-type'),/^image\/png/);
const bytes = Buffer.from(await response.arrayBuffer());
assert(bytes.equals(await readFile('public/social-card.png')));
assert.equal(bytes.readUInt32BE(16),1200);
assert.equal(bytes.readUInt32BE(20),630);
console.log('PASS OG and X metadata, HTTP 200 PNG 1200x630',bytes.length);
