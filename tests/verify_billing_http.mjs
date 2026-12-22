import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { Keypair, Transaction } from '@solana/web3.js';
import { TOKEN_PROGRAM_ID, decodeTransferCheckedInstruction } from '@solana/spl-token';
import { encode } from 'next-auth/jwt';
import { upsertAuthUser } from '../lib/authDb';
import { postgres } from '../lib/postgres';
import { TMR, USDC } from '../lib/plans';
import { localDatabase } from './localDatabase';
import nextConfig from '../next.config.mjs';

const cleanup = await localDatabase();
const server = createServer();
const originalFetch = globalThis.fetch;
let app;

try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const origin = 'http://127.0.0.1:' + port;
  process.env.NEXTAUTH_URL = origin;
  process.env.NEXTAUTH_SECRET = randomUUID();
  process.env.TMR_RECIPIENT = Keypair.generate().publicKey.toBase58();
  process.env.SOLANA_RPC_URL = origin + '/fixture-rpc';
  globalThis.__marketWarmupWorkerStarted = true;
  globalThis.__priceAlertWorkerStarted = true;
  globalThis.__demoPortfolioOrderWorkerStarted = true;
  globalThis.__signalWorkerStarted = true;

  const wallet = Keypair.generate().publicKey;
  const owner = TOKEN_PROGRAM_ID.toBase58();
  const blockhash = Keypair.generate().publicKey.toBase58();
  const mintData = Buffer.alloc(82);
  mintData[44] = 9;
  mintData[45] = 1;
  let balance = '1000000000000';
  let quotesAvailable = true;
  const buyTargets = [];
  globalThis.fetch = (input, init) => {
    const url = new URL(input.url ?? input);
    if (url.origin !== 'https://api.jup.ag') return originalFetch(input, init);
    if (!quotesAvailable) return Promise.resolve(new Response(null, { status: 503 }));
    const { inputMint, outputMint, amount } = Object.fromEntries(url.searchParams);
    if (inputMint === USDC) buyTargets.push(BigInt(amount));
    const out = String(inputMint === USDC ? BigInt(amount) * 1000n : BigInt(amount) / 1000n);
    return Promise.resolve(Response.json({
      inputMint, outputMint, inAmount: amount, otherAmountThreshold: out, outAmount: out,
      priceImpactPct: 0, swapMode: 'ExactIn', routePlan: [{}],
    }));
  };

  const payer = wallet.toBase58();
  const destination = Keypair.generate().publicKey.toBase58();
  const legacyReference = randomUUID();
  const legacyUnits = '576000000000';
  const legacySignature = '2'.repeat(88);
  const created = Date.now();
  const legacyTx = {
    slot: 1,
    blockTime: Math.floor(created / 1000),
    meta: {
      err: null, fee: 5000, preBalances: [10000, 0], postBalances: [5000, 0],
      postTokenBalances: [{
        accountIndex: 1, mint: TMR,
        uiTokenAmount: { amount: legacyUnits, decimals: 9, uiAmount: 576, uiAmountString: '576' },
      }],
    },
    transaction: {
      signatures: [legacySignature],
      message: {
        recentBlockhash: blockhash,
        accountKeys: [{ pubkey: payer, signer: true, writable: true }, { pubkey: destination, signer: false, writable: true }],
        instructions: [
          { programId: 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr', program: 'spl-memo', parsed: 'TMR:' + legacyReference },
          {
            programId: owner, program: 'spl-token',
            parsed: { type: 'transferChecked', info: { authority: payer, mint: TMR, destination, tokenAmount: { amount: legacyUnits } } },
          },
        ],
      },
    },
  };
  let rpcReads = 0;
  const withSlot = value => ({ context: { slot: 1 }, value });
  const rpc = {
    getGenesisHash: () => '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d',
    getAccountInfo: ([key]) => withSlot({
      owner, lamports: 1, executable: false, rentEpoch: 0,
      data: [key === TMR ? mintData.toString('base64') : '', 'base64'],
    }),
    getTokenAccountBalance: () => withSlot({ amount: balance, decimals: 9, uiAmount: Number(balance) / 1e9 }),
    getLatestBlockhash: () => withSlot({ blockhash, lastValidBlockHeight: 100 }),
    getTransaction: ([signature]) => {
      rpcReads++;
      return signature === legacySignature ? legacyTx : null;
    },
  };

  const { default: next } = await import('next');
  const localApp = next({
    dev: false, hostname: '127.0.0.1', port,
    conf: { ...nextConfig, experimental: { ...nextConfig.experimental, isrFlushToDisk: false } },
  });
  await localApp.prepare();
  app = localApp;
  const handle = app.getRequestHandler();
  server.on('request', async (req, res) => {
    if (req.url !== '/fixture-rpc') {
      await handle(req, res);
      return;
    }
    let body = '';
    for await (const chunk of req) body += chunk;
    const { id, method, params } = JSON.parse(body);
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(rpc[method]
      ? { jsonrpc: '2.0', id, result: rpc[method](params) }
      : { jsonrpc: '2.0', id, error: { code: -32601, message: 'Fixture method not found' } }));
  });

  const profiles = { guest: {} };
  for (const plan of ['free', 'standard', 'premium', 'legacy']) {
    const { id } = await upsertAuthUser({
      provider: 'google', providerSubject: randomUUID(), displayName: plan + ' test',
    });
    profiles[plan] = {
      id,
      token: await encode({ secret: process.env.NEXTAUTH_SECRET, token: { id, name: plan + ' test' } }),
    };
  }
  const until = created + 86400000;
  const insertOrder = postgres.prepare(`
    INSERT INTO token_monitor.tmr_orders
    (reference,user_id,plan,payer,destination,units,created_at,signature,valid_until,billing_period)
    VALUES(?,?,?,?,?,?,?,?,?,?)`);
  await insertOrder.run(randomUUID(), profiles.standard.id, 'standard', payer, destination, '30000000000', created,
    '3'.repeat(88), until, 'monthly');
  await insertOrder.run(legacyReference, profiles.legacy.id, 'premium', payer, destination, legacyUnits, created,
    null, null, 'annual');
  await postgres.prepare('INSERT INTO token_monitor.premium_grants VALUES (?,?,?)')
    .run(profiles.premium.id, created, 'verify billing');

  async function json(profile, path, body) {
    const headers = body === undefined ? {} : { 'Content-Type': 'application/json' };
    if (profile.token) headers.Cookie = 'next-auth.session-token=' + profile.token;
    const response = await fetch(origin + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers, body: JSON.stringify(body),
    });
    return { status: response.status, data: await response.json() };
  }

  const billing = (profile, body) => json(profile, '/api/billing', body);
  const prepare = (plan, period, price) => ({ action: 'prepare', plan, wallet: payer, period, price });
  for (const [name, profile] of Object.entries(profiles)) {
    const { status, data } = await billing(profile);
    assert.equal(status, 200);
    assert.deepEqual(data, {
      prices: { free: 0, standard: 7, premium: 12 },
      annualPrices: { free: 0, standard: 70, premium: 120 },
      enabled: true, recipient: process.env.TMR_RECIPIENT,
      account: name === 'guest' ? null : {
        plan: name === 'legacy' ? 'free' : name,
        source: { standard: 'payment', premium: 'grant' }[name] ?? 'free',
        until: name === 'standard' ? until : null,
      },
    });
  }
  const { free, standard, premium, guest, legacy } = profiles;
  assert.equal((await billing(guest, prepare('standard', 'monthly', 7))).status, 401);
  for (const [plan, period, price] of [
    ['standard', 'monthly', 30], ['premium', 'monthly', 60], ['standard', 'annual', 306],
    ['premium', 'annual', 576], ['standard', 'annual', 7], ['premium', 'monthly', 120],
  ]) {
    const { status, data } = await billing(free, prepare(plan, period, price));
    assert.equal(status, 409);
    assert.match(data.error, /price changed.*fresh quote/);
  }
  assert.deepEqual(buyTargets, []);
  assert.deepEqual(await postgres.prepare('SELECT plan FROM token_monitor.tmr_orders WHERE user_id=?').all(free.id), []);
  for (const active of [standard, premium]) {
    const { status, data } = await billing(active, prepare('standard', 'monthly', 7));
    assert.equal(status, 409);
    assert.match(data.error, /active plan/);
  }

  for (const [plan, period, price, units] of [
    ['standard', 'monthly', 7, 7000000000n], ['premium', 'monthly', 12, 12000000000n],
    ['standard', 'annual', 70, 70000000000n], ['premium', 'annual', 120, 120000000000n],
  ]) {
    const { status, data } = await billing(free, prepare(plan, period, price));
    assert.equal(status, 200, JSON.stringify(data));
    assert.equal(data.units, String(units));
    const tx = Transaction.from(Buffer.from(data.transaction, 'base64'));
    assert.equal(decodeTransferCheckedInstruction(tx.instructions[1]).data.amount, units);
    assert.deepEqual(await postgres.prepare('SELECT units, billing_period FROM token_monitor.tmr_orders WHERE reference=?')
      .get(data.reference), { units: String(units), billing_period: period });
  }
  assert.deepEqual(buyTargets, [7000000n, 12000000n, 70000000n, 120000000n]);
  balance = '1';
  assert.deepEqual(await billing(free, prepare('standard', 'annual', 70)),
    { status: 200, data: { units: '70000000000', balance: '1', insufficient: true } });
  balance = '1000000000000';
  quotesAvailable = false;
  const unavailable = await billing(free, prepare('premium', 'annual', 120));
  assert.equal(unavailable.status, 409);
  assert.match(unavailable.data.error, /Payments are paused/);
  quotesAvailable = true;

  const verify = { action: 'verify', reference: legacyReference, signature: legacySignature };
  assert.equal((await billing(free, verify)).status, 409);
  const now = Date.now();
  const paid = await billing(legacy, verify);
  assert.equal(paid.status, 200, JSON.stringify(paid.data));
  assert.equal(paid.data.account.plan, 'premium');
  assert.equal(paid.data.account.source, 'payment');
  const yearMs = 365 * 86400000;
  assert.ok(paid.data.account.until >= now + yearMs && paid.data.account.until <= Date.now() + yearMs);
  assert.deepEqual(await billing(legacy, verify), paid);
  assert.equal(rpcReads, 1);
  assert.equal((await billing(legacy, { ...verify, signature: '4'.repeat(88) })).status, 409);
  assert.equal((await billing(standard)).data.account.until, until);
  assert.equal((await billing(premium)).data.account.source, 'grant');

  for (const profile of [free, standard, premium]) {
    const { status, data } = await json(profile, '/api/demo-portfolios', { portfolioType: 'crypto', startingCapitalUsd: '1000' });
    assert.equal(status, 201, JSON.stringify(data));
    const { id, sessionId } = data.portfolio;
    const result = await json(profile, '/api/demo-portfolios/' + id + '/import',
      { action: 'preview', sessionId, items: [], budgetUsd: '1000' });
    assert.equal(result.status, profile === premium ? 400 : 403, JSON.stringify(result.data));
  }

  if (process.env.TEST_CHROME_PATH) {
    const { verifyPricingBrowser } = await import('./verify_pricing_browser.mjs');
    await verifyPricingBrowser(origin, profiles, [...wallet.toBytes()]);
  }
  await postgres.prepare('UPDATE token_monitor.tmr_orders SET valid_until=? WHERE user_id=? AND signature IS NOT NULL')
    .run(Date.now() - 1, standard.id);
  const afterExpiry = await billing(standard, prepare('standard', 'annual', 70));
  assert.equal(afterExpiry.status, 200, JSON.stringify(afterExpiry.data));
  assert.equal(afterExpiry.data.units, '70000000000');
  console.log('Billing HTTP passed: price contract, four transfer totals, stale prices, legacy settlement, replay, access, expiry and import gates.');
} catch (error) {
  console.error(error);
  process.exitCode = 1;
  throw error;
} finally {
  globalThis.fetch = originalFetch;
  await app?.close();
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
  await cleanup();
}
