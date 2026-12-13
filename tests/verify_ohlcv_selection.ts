import assert from 'node:assert/strict';
import axios from 'axios';
import { fetchSolanaPoolOhlcvDay, fetchSolanaPoolOhlcvHour } from '../lib/coingecko';
const original = axios.get;
const calls: URL[] = [];
axios.get = (async (url: string) => {
  calls.push(new URL(url));
  return { data: { data: { id: String(calls.length) } } };
}) as typeof axios.get;
try {
  for (const candles of [fetchSolanaPoolOhlcvHour, fetchSolanaPoolOhlcvDay]) {
    const base = await candles('pool', 12);
    const quote = await candles('pool', 12, 1, false, 'quoteMint');
    assert.notEqual(base.data?.id, quote.data?.id);
    assert.equal(calls.at(-1)?.searchParams.get('token'), 'quoteMint');
    assert.equal(calls.at(-1)?.searchParams.get('currency'), 'usd');
    assert.ok(quote.fetchedAt > 0);
    assert.deepEqual(await candles('pool', 12, 1, false, 'quoteMint'), quote);
  }
  assert.equal(calls.length, 4);
  console.log('OHLCV selection, timestamps and token-specific cache checks passed');
} finally { axios.get = original; }

const { candleCoverage } = await import('../lib/candleCoverage');
const time = 86400 * 100;
const rows = Array.from({length:30}, (_,i): [number,number,number,number,number,number] => [time-i*86400,1,2,1,2,0]);
assert.equal(candleCoverage(rows,'30d',time*1000).coverage.status, 'complete');
assert.equal(candleCoverage(rows.slice(0,9),'30d',time*1000).coverage.status, 'partial');
assert.equal(candleCoverage([...rows.slice(1),rows[1]],'30d',time*1000).coverage.received, 29);
assert.equal(candleCoverage(rows,'7d',(time+8*86400)*1000).coverage.status, 'unavailable');
