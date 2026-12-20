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
    return session.payload.user.id as string;
  }
}

const guest = new Client();
assert.equal((await guest.json('/api/watchlist')).status, 401);
assert.equal((await guest.json('/api/smart-money/follows')).status, 401);
assert.equal((await guest.json('/api/smart-money/follows', 'PUT')).status, 401);
assert.equal((await guest.json('/api/demo-portfolios')).status, 401);
assert.equal((await guest.json('/api/demo-portfolios/guest/import', 'POST', { items: [] })).status, 401);
assert.equal((await guest.json('/api/demo-portfolios/process-orders', 'POST')).status, 401);
const alice = new Client(); const bob = new Client();
const aliceId = await alice.signWallet();
const bobId = await bob.signWallet();
const followPath = '/api/smart-money/follows';
const followed = ['95TWoKkvv2z85EXBzd2z6NwbxH2f54AvwuCA9x3NoKep'];
const follow = { addresses: followed, following: true, expectedUserId: aliceId };
assert.equal((await bob.json(followPath, 'PUT', follow)).status, 409);
assert.deepEqual((await alice.json(followPath, 'PUT', follow)).payload.addresses, followed);
assert.deepEqual((await alice.json(followPath, 'PUT', follow)).payload.addresses, followed);
assert.deepEqual((await bob.json(followPath)).payload.addresses, []);
assert.equal((await bob.json(followPath, 'PUT', { ...follow, expectedUserId: bobId, following: false })).status, 200);
assert.deepEqual((await alice.json(followPath)).payload.addresses, followed);
assert.deepEqual((await alice.json(followPath, 'PUT', { ...follow, following: false })).payload.addresses, []);
console.log('Smart Money follows require an account and isolate each user’s watchlist');
const entry = { assetId: 'mint-a', note: 'private note', addedAt: new Date().toISOString() };
assert.equal((await alice.json('/api/watchlist', 'POST', { expectedUserId: 'changed-account', items: [entry] })).status, 409);
assert.deepEqual((await alice.json('/api/watchlist')).payload.items, []);
assert.equal((await alice.json('/api/watchlist', 'POST', { items: [entry] })).status, 200);
assert.equal((await alice.json('/api/watchlist')).payload.items.length, 1);
assert.deepEqual((await bob.json('/api/watchlist')).payload.items, []);
assert.equal((await bob.json('/api/watchlist', 'DELETE', { assetId: 'mint-a' })).payload.removed, false);
assert.equal((await alice.json('/api/watchlist')).payload.items.length, 1);
const created = await alice.json('/api/demo-portfolios', 'POST', { portfolioType: 'crypto', startingCapitalUsd: '1000' });
assert.equal(created.status, 201);
const id = created.payload.portfolio.id;
assert.equal((await bob.json(`/api/demo-portfolios/${id}`)).status, 404);
const importBody = { sessionId: created.payload.portfolio.sessionId, items: ['So11111111111111111111111111111111111111112'] };
const importRoute = `/api/demo-portfolios/${id}/import`;
assert.equal((await bob.json(importRoute, 'POST', importBody)).status, 404);
assert.equal((await alice.json(importRoute, 'POST', importBody)).status, 403);
assert.equal((await alice.json(`/api/demo-portfolios/${id}`)).status, 200);
assert.equal((await alice.json(`/api/demo-portfolios/${id}/orders`, 'POST', { side: 'buy', quantity: '0', assetMint: 'x', idempotencyKey: 'x' })).status, 400);
assert.equal((await alice.json(`/api/demo-portfolios/${id}/history`)).status, 200);
assert.equal((await alice.request(`/api/demo-portfolios/${id}/export`)).status, 200);
assert.equal((await alice.json(`/api/demo-portfolios/${id}/reset`, 'POST', { startingCapitalUsd: '500' })).status, 200);
const resets = await Promise.all(Array.from({ length: 4 }, () =>
  alice.json(`/api/demo-portfolios/${id}/reset`, 'POST', { startingCapitalUsd: '500' })));
assert.ok(resets.some(r => r.status === 200));
assert.ok(resets.every(r => r.status === 200 || r.status === 409));
console.log('Concurrent portfolio reset statuses', resets.map(r => r.status));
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
  const submit = (params: object) => alice.json(`/api/demo-portfolios/${id}/orders`, 'POST', { assetMint: mint, ...params });
  assert.equal((await submit({side:'buy',quantity:'0.1',orderType:'market',idempotencyKey:'buy-for-exits'})).status,200);
  for (const [orderType, stopPriceUsd] of [['stop_loss','100000'], ['take_profit','0.001']]) {
    const exit = await submit({orderType,side:'sell',quantity:'0.05',stopPriceUsd,idempotencyKey:orderType});
    assert.equal(exit.status,201);
  }
  assert.equal((await bob.json('/api/demo-portfolios/process-orders','POST')).payload.processed,0);
  assert.equal((await alice.json('/api/demo-portfolios/process-orders','POST')).status,200);
  const fills = await alice.json(`/api/demo-portfolios/${id}/orders?status=filled`);
  assert.deepEqual(fills.payload.orders.map((row: {orderType:string})=>row.orderType).sort(),['stop_loss','take_profit']);
  const assets = await alice.json('/api/stocks?sort=liquidity&limit=10');
  const stock = assets.payload.data?.find((asset: {tokenPriceUsd:number})=>asset.tokenPriceUsd>1);
  assert.ok(stock, 'Expected a priced, verified stock');
  const metrics = (await alice.json(`/api/demo-portfolios/${id}/analytics`)).payload;
  assert.equal(metrics.completedTradeCount, 4);
  assert.equal(metrics.activePositionCount, 0);
  assert.ok(metrics.bestTradeCents !== null && metrics.worstTradeCents !== null);
  assert.equal(BigInt(metrics.cashBalanceCents) - BigInt(metrics.initialCapitalCents), BigInt(metrics.realizedPnlCents));
  assert.equal(metrics.maximumDrawdownPct, null);
  assert.equal(metrics.volatilityPct, null);
  const stored = (await alice.json(`/api/demo-portfolios/${id}/history`)).payload.snapshots;
  assert.equal(stored[0].portfolioValueCents,metrics.portfolioValueCents);
  const alert = await guest.json('/api/stocks/alerts','POST',{mintAddress:mint,alertType:'price_above',thresholdValue:0.001,cooldownMinutes:60});
  assert.equal(alert.status,200);
  const check = await guest.json('/api/stocks/alerts/evaluate','POST');
  assert.equal(check.status,200);
  assert.equal(check.payload.events.length,1);
  assert.equal((await guest.json('/api/stocks/alerts/evaluate','POST')).payload.created,0);
  assert.equal((await guest.json('/api/stocks/watchlist','POST',{mintAddress:stock.mintAddress,name:stock.companyName})).status,200);
  await guest.signWallet();
  assert.equal((await guest.json('/api/stocks/watchlist')).payload.items.length,1);
  assert.equal((await guest.json('/api/stocks/alerts')).payload.events.length,1);
  assert.equal((await bob.json('/api/stocks/alerts','DELETE',{id:alert.payload.id})).payload.removed,false);
  assert.equal((await guest.json('/api/stocks/alerts','DELETE',{id:alert.payload.id})).payload.removed,true);
  assert.equal((await guest.json('/api/stocks/watchlist','DELETE',{mintAddress:stock.mintAddress})).payload.removed,true);
  console.log('Live valuations, alert event, cooldown, stock watchlist migration and ownership checks passed');
  const stockPortfolio = await alice.json('/api/demo-portfolios','POST',{portfolioType:'stocks',startingCapitalUsd:'100000'});
  const stockId = stockPortfolio.payload.portfolio.id;
  const stockOrder = {assetMint:stock.mintAddress,orderType:'market',quantity:'0.1'};
  assert.equal((await submit({...stockOrder,side:'buy',idempotencyKey:'wrong-class'})).status,400);
  for (const side of ['buy','sell']) {
    const trade = await alice.json(`/api/demo-portfolios/${stockId}/orders`,'POST',{...stockOrder,side,idempotencyKey:'stock-'+side});
    assert.equal(trade.status,200,trade.payload.error);
  }
  assert.equal((await alice.json(`/api/demo-portfolios/${stockId}/trades`)).payload.trades.length,2);
  console.log('Live stock buy/sell, cross-class exclusion and pending stop-loss/take-profit execution checks passed');
  console.log('Live CoinGecko demo buy, sell, idempotency, pending order, cancellation, analytics and export checks passed');
}
console.log('HTTP wallet sign-in, session ownership, favorites, portfolio creation, reset, history and export checks passed');
