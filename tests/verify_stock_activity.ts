import assert from 'node:assert/strict';
import bs58 from 'bs58';
import { Keypair } from '@solana/web3.js';
import { GET } from '../app/api/stock-activity/route';
import { APPROVED_SWAP_FEE_BPS } from '../lib/jupiterFeePolicy';
import { createOrGetPortfolio } from '../lib/portfolioDb';
import { feeAddress, portfolioSwapProgram, USDC_MINT } from '../lib/portfolioSwap';
import { executeMarketOrder } from '../lib/portfolioTrading';
import { postgres } from '../lib/postgres';
import { recentPurchases, stockActivity } from '../lib/stockActivity';
import { localDatabase } from './localDatabase';

const address = () => Keypair.generate().publicKey.toBase58();
const [buyer, source, output, apple, nvidia, unknown] = Array.from({ length: 6 }, address);
const usdc = USDC_MINT.toBase58();
const now = Date.now();
const minute = Math.floor(now / 60000) * 60000 - 60000;
const blockTime = minute / 1000 - 120;
const keys = [buyer, source, output, usdc, apple, feeAddress.toBase58()];
const balance = (accountIndex: number, mint: string, amount: string) => ({
  accountIndex, mint, owner: accountIndex === 5 ? keys[5] : buyer,
  uiTokenAmount: { amount, decimals: 6, uiAmount: Number(amount) / 1e6 },
});

function transaction(signature: string, shared = false) {
  const data = Buffer.alloc(40);
  data.write(shared ? 'd19853937cfed8e9' : 'bb64facc31c4af14', 'hex');
  data.writeUInt16LE(APPROVED_SWAP_FEE_BPS, shared ? 27 : 26);
  const accounts = (shared ? [3,0,1,3,3,2,3,4,3,3,3,3,5] : [0,1,2,3,4,3,3,3,3,3,5]).map(i => keys[i]);
  return {
    slot: 123, version: 0, blockTime,
    transaction: { signatures: [signature], message: {
      recentBlockhash: address(),
      accountKeys: keys.map((pubkey, i) => ({ pubkey, signer: !i, writable: true })),
      instructions: [{ accounts, programId: portfolioSwapProgram.toBase58(), data: bs58.encode(data) }],
    } },
    meta: {
      err: null as unknown, fee: 5000, preBalances: [], postBalances: [],
      preTokenBalances: [balance(1, usdc, '1000000')],
      postTokenBalances: [balance(1, usdc, '0'), balance(2, apple, '990'), balance(5, usdc, '5000')],
    },
  };
}

const cleanup = await localDatabase();
const originalFetch = global.fetch;
const originalKey = process.env.HELIUS_API_KEY;
try {
  assert.deepEqual(await stockActivity(now, []), []);
  await postgres.prepare(`INSERT INTO token_monitor.stock_issuers
    (slug,name,platform,backing_model,updated_at) VALUES ('issuer','Issuer','Solana','test',0)`).run();
  for (const [mint, ticker] of [[apple, 'AAPL'], [nvidia, 'NVDA'], [unknown, 'BAD']]) {
    await postgres.prepare(`INSERT INTO token_monitor.stock_tokens
      (mint_address,coingecko_id,token_ticker,company_name,underlying_ticker,issuer_slug,category,
        backing_model,verification_status,verification_source,verified_at,updated_at)
      VALUES (?, 'coin','token','Company',?,'issuer','Tokenized stock','test',?,'test',0,0)`)
      .run(mint, ticker, mint === unknown ? 'unverified' : 'verified');
  }
  for (const mint of [nvidia, unknown]) {
    await postgres.prepare(`INSERT INTO token_monitor.stock_watchlists
      (guest_id,mint_address,name,created_at) VALUES ('secret-owner',?,'secret-name',?)`).run(mint, minute - 60000);
  }
  for (const userId of ['alice', 'bob']) {
    const portfolio = await createOrGetPortfolio({userId, portfolioType: 'stocks', startingCapitalCents: 10000000n});
    for (const [assetMint, side] of [[apple, 'buy'], [nvidia, 'buy'], [apple, 'sell']] as const) {
      await executeMarketOrder({userId, portfolioId: portfolio.id, assetMint, side, quantityText: '1',
        idempotencyKey: address(), quoteOverride: {
          mintAddress: assetMint, name: 'private', symbol: 'untrusted', issuer: null,
          priceUsdCents: 100n, priceUsdUnits: 1000000000000n, legacyPriceAccurate: true,
          volume24hUsdCents: null, marketCapUsdCents: null, liquidityUsdCents: null,
          quoteTimestamp: Date.now(), dataSource: 'test', stale: false, freshnessSeconds: 0,
        }});
    }
  }
  await postgres.prepare('UPDATE token_monitor.demo_portfolio_trades SET executed_at = ?').run(minute + 1234);
  const paper = [
    { action: 'buy', minute, symbols: ['AAPL','NVDA'] },
    { action: 'sell', minute, symbols: ['AAPL'] },
    { action: 'watch', minute: minute - 60000, symbols: ['NVDA'] },
  ];
  assert.deepEqual(await stockActivity(now, [{mint: apple, at: now + 1}, {mint: apple, at: 1}]), paper);

  // Exercise the SDK parsing with finalized RPC fixtures. No network or signing.
  const fixtures = Array.from({length: 5}, (_, i) => transaction(String(i + 1).repeat(64), i === 1));
  fixtures[1].blockTime -= 60;
  fixtures[2].meta.err = { InstructionError: [0, 'InvalidArgument'] };
  fixtures[3].meta.postTokenBalances.pop();
  fixtures[4].meta.postTokenBalances[1].owner = address();
  for (const tx of fixtures.slice(2)) tx.blockTime -= 180;
  process.env.HELIUS_API_KEY = 'test';
  let requests = 0;
  global.fetch = async (_, init) => {
    requests++;
    const body = JSON.parse(String(init?.body));
    const wrap = (id: string, result: unknown) => ({ jsonrpc: '2.0', id, result });
    if (Array.isArray(body)) return Response.json(body.map(({method, params, id}, index) => {
      assert.equal(method, 'getTransaction');
      assert.equal(params[1].commitment, 'finalized');
      return wrap(id, fixtures[index]);
    }));
    assert.equal(body.method, 'getSignaturesForAddress');
    assert.equal(body.params[0], feeAddress.toBase58());
    assert.equal(body.params[1].commitment, 'finalized');
    return Response.json(wrap(body.id, fixtures.map(tx => ({
      signature: tx.transaction.signatures[0], slot: 123, memo: null, err: null, blockTime: tx.blockTime,
    }))));
  };
  const responses = await Promise.all([GET(), GET()]);
  for (const response of responses) {
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { items: [...paper,
      { action: 'checkout', minute: blockTime * 1000, symbols: ['AAPL'] },
      { action: 'checkout', minute: (blockTime - 60) * 1000, symbols: ['AAPL'] },
    ] });
  }
  assert.equal(requests, 2);
  assert.equal((await recentPurchases(0)).length, 2);
  assert.equal(requests, 3, 'only the signature list should be refreshed');
  await postgres.prepare("UPDATE token_monitor.demo_portfolios SET session_id = 'reset'").run();
  assert.deepEqual(await stockActivity(now, []), paper.slice(2));
  assert.deepEqual(await stockActivity(now + 31 * 86400000, []), []);
  console.log('Verified anonymous grouped trades, watchlists, resets, expiration, finalized checkouts, rejected receipts and shared requests.');
} finally {
  global.fetch = originalFetch;
  if (originalKey === undefined) delete process.env.HELIUS_API_KEY;
  else process.env.HELIUS_API_KEY = originalKey;
  await cleanup();
}
