import assert from 'node:assert/strict';
import nacl from 'tweetnacl';
import bs58 from 'bs58';

const origin = process.env.TEST_BASE_URL || 'http://127.0.0.1:3100';
class Client {
  cookies = new Map<string, string>();
  async request(path: string, options: RequestInit = {}) {
    const headers = new Headers(options.headers);
    if (this.cookies.size) headers.set('cookie', Array.from(this.cookies, ([key, value]) => `${key}=${value}`).join('; '));
    const response = await fetch(origin + path, { ...options, headers, redirect: 'manual' });
    for (const cookie of response.headers.getSetCookie()) {
      const [pair] = cookie.split(';'); const at = pair.indexOf('=');
      if (at > 0) this.cookies.set(pair.slice(0, at), pair.slice(at + 1));
    }
    return response;
  }
  async json(path: string, method = 'GET', body?: object) {
    const response = await this.request(path, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const payload = await response.json();
    return { status: response.status, payload };
  }
  async signWallet() {
    const key = nacl.sign.keyPair(); const address = bs58.encode(key.publicKey);
    const challenge = await this.json('/api/auth/wallet-challenge', 'POST', { address });
    assert.equal(challenge.status, 200);
    const csrf = await this.json('/api/auth/csrf');
    const signature = bs58.encode(nacl.sign.detached(new TextEncoder().encode(challenge.payload.message), key.secretKey));
    const form = new URLSearchParams({ csrfToken: csrf.payload.csrfToken, address, nonce: challenge.payload.nonce, signature, json: 'true' });
    const response = await this.request('/api/auth/callback/wallet', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: form });
    assert.equal(response.status, 200, 'wallet sign-in callback');
    const session = await this.json('/api/auth/session');
    assert.ok(session.payload.user?.id, 'signed-in session includes internal user ID');
  }
}

const guest = new Client();
assert.equal((await guest.json('/api/watchlist')).status, 401);
assert.equal((await guest.json('/api/demo-portfolios')).status, 401);
assert.equal((await guest.json('/api/demo-portfolios/process-orders', 'POST')).status, 401);
const alice = new Client(); const bob = new Client();
await alice.signWallet(); await bob.signWallet();
const entry = { assetId: 'mint-a', note: 'private note', addedAt: new Date().toISOString() };
assert.equal((await alice.json('/api/watchlist', 'POST', { items: [entry] })).status, 200);
assert.equal((await alice.json('/api/watchlist')).payload.items.length, 1);
assert.deepEqual((await bob.json('/api/watchlist')).payload.items, []);
assert.equal((await bob.json('/api/watchlist', 'DELETE', { assetId: 'mint-a' })).payload.removed, false);
assert.equal((await alice.json('/api/watchlist')).payload.items.length, 1);
const created = await alice.json('/api/demo-portfolios', 'POST', { portfolioType: 'crypto', startingCapitalUsd: '1000' });
assert.equal(created.status, 201);
const id = created.payload.portfolio.id;
assert.equal((await bob.json(`/api/demo-portfolios/${id}`)).status, 404);
assert.equal((await alice.json(`/api/demo-portfolios/${id}`)).status, 200);
assert.equal((await alice.json(`/api/demo-portfolios/${id}/orders`, 'POST', { side: 'buy', quantity: '0', assetMint: 'x', idempotencyKey: 'x' })).status, 400);
assert.equal((await alice.json(`/api/demo-portfolios/${id}/history`)).status, 200);
assert.equal((await alice.request(`/api/demo-portfolios/${id}/export`)).status, 200);
assert.equal((await alice.json(`/api/demo-portfolios/${id}/reset`, 'POST', { startingCapitalUsd: '500' })).status, 200);
if (process.env.TEST_LIVE_QUOTES === '1') {
  const mint = 'So11111111111111111111111111111111111111112';
  const quote = await alice.json(`/api/demo-portfolios/${id}/quote`, 'POST', { assetMint: mint });
  assert.equal(quote.status, 200, `Live quote failed: ${quote.payload.error || ''}`);
  const buy = await alice.json(`/api/demo-portfolios/${id}/orders`, 'POST', { assetMint: mint, side: 'buy', orderType: 'market', quantity: '0.1', idempotencyKey: 'http-buy' });
  assert.equal(buy.status, 200, `Market buy failed: ${buy.payload.error || ''}`);
  const duplicate = await alice.json(`/api/demo-portfolios/${id}/orders`, 'POST', { assetMint: mint, side: 'buy', orderType: 'market', quantity: '0.1', idempotencyKey: 'http-buy' });
  assert.equal(duplicate.status, 200);
  assert.equal(duplicate.payload.trade.id, buy.payload.trade.id);
  const order = await alice.json(`/api/demo-portfolios/${id}/orders`, 'POST', { assetMint: mint, side: 'sell', orderType: 'limit', quantity: '0.05', limitPriceUsd: '100000', idempotencyKey: 'http-limit' });
  assert.equal(order.status, 201, `Limit order failed: ${order.payload.error || ''}`);
  assert.equal((await bob.json(`/api/demo-portfolios/${id}/orders/${order.payload.orderId}/cancel`, 'POST')).status, 404);
  assert.equal((await alice.json(`/api/demo-portfolios/${id}/orders/${order.payload.orderId}/cancel`, 'POST')).status, 200);
  const sell = await alice.json(`/api/demo-portfolios/${id}/orders`, 'POST', { assetMint: mint, side: 'sell', orderType: 'market', quantity: '0.1', idempotencyKey: 'http-sell' });
  assert.equal(sell.status, 200, `Market sell failed: ${sell.payload.error || ''}`);
  const lowMint = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
  const smallQuote = await alice.json(`/api/demo-portfolios/${id}/quote`, 'POST', { assetMint: lowMint });
  assert.equal(smallQuote.status, 200, `Sub-cent quote failed: ${smallQuote.payload.error || ''}`);
  assert.ok(Number(smallQuote.payload.quote.priceUsd) > 0);
  assert.equal(smallQuote.payload.quote.priceUsdCents, null);
  const smallBuy = await alice.json(`/api/demo-portfolios/${id}/orders`, 'POST', { assetMint: lowMint, side: 'buy', orderType: 'market', quantity: '1000000', idempotencyKey: 'small-buy' });
  assert.equal(smallBuy.status, 200, `Sub-cent buy failed: ${smallBuy.payload.error || ''}`);
  assert.ok(Number(smallBuy.payload.executionPriceUsd) > 0);
  assert.equal(smallBuy.payload.executionPriceCents, null);
  const smallLimit = (Number(smallQuote.payload.quote.priceUsd) * 2).toFixed(12);
  const smallOrder = await alice.json(`/api/demo-portfolios/${id}/orders`, 'POST', { assetMint: lowMint, side: 'sell', orderType: 'limit', quantity: '500000', limitPriceUsd: smallLimit, idempotencyKey: 'small-limit' });
  assert.equal(smallOrder.status, 201, `Sub-cent limit order failed: ${smallOrder.payload.error || ''}`);
  const pending = await alice.json(`/api/demo-portfolios/${id}/orders?status=pending`);
  assert.ok(pending.payload.orders.some((order: { id: string; limitPriceUsd: string }) => order.id === smallOrder.payload.orderId && Number(order.limitPriceUsd) === Number(smallLimit)));
  assert.equal((await alice.json(`/api/demo-portfolios/${id}/orders/${smallOrder.payload.orderId}/cancel`, 'POST')).status, 200);
  const smallSell = await alice.json(`/api/demo-portfolios/${id}/orders`, 'POST', { assetMint: lowMint, side: 'sell', orderType: 'market', quantity: '1000000', idempotencyKey: 'small-sell' });
  assert.equal(smallSell.status, 200, `Sub-cent sell failed: ${smallSell.payload.error || ''}`);
  assert.equal((await alice.json(`/api/demo-portfolios/${id}/trades`)).payload.trades.length, 4);
  assert.equal((await alice.json(`/api/demo-portfolios/${id}/analytics`)).status, 200);
  const csv = await (await alice.request(`/api/demo-portfolios/${id}/export`)).text();
  assert.match(csv, /http-buy|SOL|Solana/);
  console.log('Live CoinGecko demo buy, sell, idempotency, pending order, cancellation, analytics and export checks passed');
}
console.log('HTTP wallet sign-in, session ownership, favorites, portfolio creation, reset, history and export checks passed');
