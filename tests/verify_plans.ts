import { PRICE_UNITS_PER_CENT } from '../lib/portfolioAccounting';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Keypair, PublicKey, type ParsedTransactionWithMeta } from '@solana/web3.js';
import { localDatabase } from './localDatabase';
import { postgres } from '../lib/postgres';
import { upsertAuthUser, mergeFavorites, listFavorites } from '../lib/authDb';
import { addStockWatchlistItem, mergeGuestStockData, listStockWatchlistItems } from '../lib/stocksDb';
import { createOrGetPortfolio } from '../lib/portfolioDb';
import { executeMarketOrder } from '../lib/portfolioTrading';
import { membership, limits } from '../lib/entitlements';
import { quotePlan } from '../lib/tmrQuote';
import { TMR, USDC, annualSavings, annualMonthlyEquivalent, plans, planPrice, planExpiry } from '../lib/plans';
import { matchesPayment, checkout } from '../lib/billing';
import { concurrentPremiumExpiry, standardCredit } from '../lib/planUpgrade';
const mock = async (inputMint: string, outputMint: string, amount: bigint) => {
  const out = String(inputMint === USDC ? amount * 1000n : amount / 1000n);
  return {
    inputMint,
    outputMint,
    inAmount: String(amount),
    otherAmountThreshold: out,
    outAmount: out,
    priceImpactPct: 0,
    swapMode: 'ExactIn',
    routePlan: [{}],
  };
};
for (const [plan, monthly, annual] of [['free', 0, 0], ['standard', 7, 70], ['premium', 12, 120]] as const) {
  assert.equal(planPrice(plan, 'monthly'), monthly);
  assert.equal(planPrice(plan, 'annual'), annual);
}
assert.deepEqual(annualSavings('standard'), { base: 84, amount: 14, percent: '16.67' });
assert.deepEqual(annualSavings('premium'), { base: 144, amount: 24, percent: '16.67' });
assert.equal(annualMonthlyEquivalent('standard'), '5.83');
assert.equal(annualMonthlyEquivalent('premium'), '10.00');
assert.deepEqual(Object.values(plans).map(plan => plan.limit), [10, 50, 200]);
assert.equal(planExpiry(123, 'annual'), 123 + 365 * 86400000);
assert.equal(planExpiry(123, 'monthly'), 123 + 30 * 86400000);
assert.equal(await quotePlan('standard', mock), 7000000000n);
assert.equal(await quotePlan('premium', mock), 12000000000n);
assert.equal(await quotePlan('standard', mock, 'annual'), 70000000000n);
assert.equal(await quotePlan('premium', mock, 'annual'), 120000000000n);
const day = 86400000;
const terms = [{ until: 15 * day, period: 'monthly' }, { until: 380 * day, period: 'annual' }] as const;
assert.equal(standardCredit([...terms], 0, 15 * day), 350);
assert.equal(standardCredit([...terms], 0, 30 * day), 638);
assert.equal(standardCredit([...terms], 15 * day, 380 * day), 7000);
assert.equal(standardCredit([...terms], 380 * day, 400 * day), 0);
assert.equal(concurrentPremiumExpiry([], 30 * day, 'monthly', 350), 51.25 * day);
assert.equal(await quotePlan('premium', mock, 'monthly', 350), 8500000000n);
await assert.rejects(quotePlan('premium', mock, 'monthly', 1200), /paused/);
for (const invalid of [
  { priceImpactPct: '-1', outUsdValue: 0 }, { priceImpactPct: '' }, { priceImpactPct: false },
  { outUsdValue: 0 }, { otherAmountThreshold: '1' }, { routePlan: 'unknown' },
  { outAmount: '18446744073709551616', otherAmountThreshold: '18446744073709551616' },
]) {
  for (const input of [TMR, USDC]) {
    await assert.rejects(quotePlan('standard', async (i, o, a) => ({
      ...(await mock(i, o, a)), ...(i === input ? invalid : {}),
    })), /paused/);
  }
}
process.env.TMR_RECIPIENT = Keypair.generate().publicKey.toBase58();
await assert.rejects(checkout('test', 'standard', 'unused', 7, 'annual'), /price changed/);
await assert.rejects(
  quotePlan('premium', async () => ({ error: 'No route' })),
  /paused/,
);
await assert.rejects(
  quotePlan('standard', async (i, o, a) => ({ ...(await mock(i, o, a)), outputMint: 'fake' })),
  /paused/,
);
const payer = Keypair.generate().publicKey,
  destination = Keypair.generate().publicKey;
const order = {
  payer: payer.toBase58(),
  destination: destination.toBase58(),
  reference: randomUUID(),
  units: '30000000000',
  created_at: Date.now(),
  signature: null,
};
const payment = {
  blockTime: Math.floor(Date.now() / 1000),
  meta: {
    err: null,
    postTokenBalances: [{ accountIndex: 1, mint: TMR, uiTokenAmount: { amount: order.units } }],
  },
  transaction: {
    message: {
      accountKeys: [{ pubkey: payer, signer: true }, { pubkey: destination }],
      instructions: [
        {
          programId: new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'),
          parsed: 'TMR:' + order.reference,
        },
        {
          programId: new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'),
          parsed: {
            type: 'transferChecked',
            info: {
              mint: TMR,
              authority: order.payer,
              destination: order.destination,
              tokenAmount: { amount: order.units },
            },
          },
        },
      ],
    },
  },
} as unknown as ParsedTransactionWithMeta;
assert(matchesPayment(order, payment));
for (const change of [
  { reference: 'other' },
  { units: '1' },
  { destination: order.payer },
  { payer: order.destination },
])
  assert(!matchesPayment({ ...order, ...change }, payment));
payment.meta!.postTokenBalances![0].mint = USDC;
assert(!matchesPayment(order, payment));
const cleanup = await localDatabase();
try {
  const { id } = await upsertAuthUser({ provider: 'google', providerSubject: randomUUID() });
  const item = (n: number) => ({ assetId: 'id' + n, note: '', addedAt: new Date().toISOString() });
  await mergeFavorites(
    id,
    Array.from({ length: 9 }, (_, i) => item(i)),
  );
  await assert.rejects(mergeFavorites(id, [item(9), item(10)]), /10 tokens/);
  const results = await Promise.allSettled([
    mergeFavorites(id, [item(9)]),
    mergeFavorites(id, [item(10)]),
  ]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal((await listFavorites(id)).length, 10);
  await mergeFavorites(id, [item(1)]);
  for (let n = 0; n < 10; n++) await addStockWatchlistItem('user:' + id, 's' + n, null);
  await assert.rejects(addStockWatchlistItem('user:' + id, 's10', null), /10 watched/);
  await addStockWatchlistItem('guest:test', 'extra', null);
  await mergeGuestStockData('guest:test', 'user:' + id);
  assert.equal((await listStockWatchlistItems('guest:test')).length, 1);
  const pf = await createOrGetPortfolio({
    userId: id,
    portfolioType: 'crypto',
    startingCapitalCents: 1000000n,
  });
  const buy = (assetMint: string) =>
    executeMarketOrder({
      userId: id,
      portfolioId: pf.id,
      assetMint,
      side: 'buy',
      quantityText: '1',
      idempotencyKey: randomUUID(),
      quoteOverride: {
        mintAddress: assetMint,
        name: 'test',
        symbol: 'AAA',
        issuer: null,
        priceUsdCents: 100n,
        priceUsdUnits: 100n * PRICE_UNITS_PER_CENT,
        legacyPriceAccurate: true,
        marketCapUsdCents: null,
        volume24hUsdCents: null,
        liquidityUsdCents: null,
        dataSource: 'demo',
        quoteTimestamp: Date.now(),
        stale: false,
        freshnessSeconds: 0,
      },
    });
  for (let i = 0; i < 10; i++) await buy('asset' + i);
  await buy('asset0');
  await assert.rejects(buy('asset10'), /10 open/);
  await postgres
    .prepare(
      `INSERT INTO token_monitor.tmr_orders
      (reference,user_id,plan,payer,destination,units,created_at,signature,valid_until)
      VALUES ('test',?,'standard','payer','dest','1',0,'signature',?)`,
    )
    .run(id, Date.now() + 60000);
  assert.equal((await limits(id)).limit, 50);
  await buy('asset10');
  await mergeFavorites(id, [item(99)]);
  await postgres.prepare('UPDATE token_monitor.tmr_orders SET valid_until=1').run();
  assert.equal((await membership(id)).plan, 'free');
  assert.equal((await listFavorites(id)).length, 11);
  assert.equal((await listStockWatchlistItems('user:' + id)).length, 10);
  await assert.rejects(buy('asset11'), /10 open/);
  console.log('Quotes, TMR settlement, free limits, concurrent merge, upgrade and expiry passed.');
} finally {
  await cleanup();
}
