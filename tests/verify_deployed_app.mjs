import assert from 'node:assert/strict';

const origin = new URL(process.env.TEST_PUBLIC_ORIGIN || 'https://token-monitor-2.vercel.app').origin;
const mint = 'So11111111111111111111111111111111111111112';
async function get(path, expected = 200) {
  const response = await fetch(origin + path, { redirect: 'manual', signal: AbortSignal.timeout(45000) });
  assert.equal(response.status, expected, path + ' returned ' + response.status);
  return response;
}
const auth = await (await get('/api/auth/providers')).json();
assert.equal(auth.google.callbackUrl, origin + '/api/auth/callback/google');
assert.equal(auth.wallet.type, 'credentials');
console.log('Google callback origin and wallet provider verified');
const history = await (await get('/api/v1/tokens/' + mint + '/coverage?days=1')).json();
assert.equal(history.apiVersion, '1');
assert.ok(history.coverage);
assert.ok(Number.isFinite(history.generatedAt));
console.log('PostgreSQL coverage query succeeded');
await get('/api/demo-portfolios', 401);
await get('/api/watchlist', 401);
console.log('Private portfolios and favorites require login');
for (const path of ['/', '/account', '/alerts', '/reports', '/watchlist', '/portfolios']) {
  const page = await get(path);
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.ok((await page.text()).includes('Token Monitor'));
  console.log('Page available', path);
}
