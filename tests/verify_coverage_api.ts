import { localDatabase } from './localDatabase';
const cleanup = await localDatabase();
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coverage-api-'));
process.env.TOKEN_MONITOR_DATA_DIR = dir;
const { GET } = await import('../app/api/v1/tokens/[mint]/coverage/route');
const { recordTokenObservations } = await import('../lib/observationDb');
const mint = 'So11111111111111111111111111111111111111112';
const query = (q: string) => GET(new NextRequest('http://localhost/api/v1/tokens/' + mint + '/coverage?' + q), { params: Promise.resolve({ mint }) });
try {
  for (const bad of ['days=0', 'days=366', 'days=2.5', 'from=-1', 'maxGapMs=1000']) {
    assert.equal((await query(bad)).status, 400);
  }
  const to = Date.now();
  const hourly = 3600000;
  const token = {id: mint, type:'token' as const, attributes: {address:mint,price_usd:'1'}};
  for (let i=0; i<=24; i++) {
    await recordTokenObservations([{...token,attributes:{...token.attributes,price_usd:String(1+i)}}], 'test', to-(24-i)*hourly);
  }
  const response = await query('days=1&to=' + to);
  assert.equal(response.headers.get('x-api-version'), '1');
  const body = await response.json();
  assert.equal(body.coverage.samples,25);
  assert.equal(body.summary.priceChangePct,2400);
  assert.equal((await (await query('days=7')).json()).summary,null);
  console.log('Coverage window, gap, sample and summary API tests passed');
} finally { await cleanup(); fs.rmSync(dir,{recursive:true,force:true}); }
