// Live smoke test. Uses the running app's configured providers and their API credits.
import assert from 'node:assert/strict';

const origin = process.env.TEST_PUBLIC_ORIGIN || 'http://127.0.0.1:3040';
async function get(path) {
  const response = await fetch(origin + path, { signal: AbortSignal.timeout(90000) });
  assert.equal(response.status, 200, path);
  return response;
}
function checkSparkline(row) {
  assert(row.points.length > 1 && row.points.every(price => Number.isFinite(price) && price > 0));
}
const quotes = await (await get('/api/markets')).json();
assert.deepEqual(quotes.map(q => q.id).sort(), ['bitcoin', 'ethereum', 'solana']);
for (const quote of quotes) {
  checkSparkline(quote);
  const html = await (await get('/markets/' + quote.id)).text();
  assert(html.includes('class="price-plot"') && html.includes(quote.symbol), quote.id);
  assert(!html.includes('<dialog class="market-chart"'));
}
const { data } = await (await get('/api/stocks?category=Tokenized%20stock&sort=volume&limit=3&sparkline=true')).json();
assert.equal(new Set(data.map(row => row.mintAddress)).size, 3);
for (const asset of data) {
  checkSparkline(asset);
  const detail = await (await get('/api/stocks/' + asset.mintAddress + '?history=true')).json();
  assert.equal(detail.asset.coingeckoId, asset.coingeckoId);
  assert(detail.history.length > 1);
  let previous = 0;
  for (const [time, price] of detail.history) {
    assert(Number.isFinite(time) && time > previous && Number.isFinite(price) && price > 0);
    previous = time;
  }
}
console.log('Six USD sparklines, three crypto pages and three verified stock histories passed.');
