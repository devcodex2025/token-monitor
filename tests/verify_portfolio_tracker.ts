import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import axios from 'axios';
import { Connection, PublicKey } from '@solana/web3.js';
import { NATIVE_MINT } from '@solana/spl-token';
import { POST } from '../app/api/portfolios/tracker/route';
import { clearCoinGeckoCache } from '../lib/coingecko';
import { scanSolanaWalletTokenHoldings, SPL_TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID } from '../lib/walletAudit';
import type { TrackedPortfolio } from '../types/trackedPortfolio';

function address(index: number) {
  const bytes = new Uint8Array(32);
  new DataView(bytes.buffer).setUint32(28, index);
  return new PublicKey(bytes).toBase58();
}

const wallet = address(900);
const regularMint = address(10);
const unknownMint = address(11);
const wholeUnitMint = address(12);
const wrappedSol = NATIVE_MINT.toBase58();
const endpoint = 'http://localhost/api/portfolios/tracker';

function tokenAccount(mint: string, rawAmount: string, decimals: number) {
  return { account: { data: { parsed: { info: {
    mint, tokenAmount: { amount: rawAmount, decimals, uiAmount: Number(rawAmount) / 10 ** decimals },
  } } } } };
}

function mockProviders(t: TestContext, options: {
  lamports?: number;
  spl?: ReturnType<typeof tokenAccount>[];
  token2022?: ReturnType<typeof tokenAccount>[];
  prices?: Record<string, string>;
  failQuoteFor?: string;
  accountIsMint?: boolean;
  failRpc?: boolean;
} = {}) {
  clearCoinGeckoCache();
  const dbUrl = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  t.after(() => {
    clearCoinGeckoCache();
    if (dbUrl !== undefined) process.env.DATABASE_URL = dbUrl;
  });
  const rpc = t.mock.method(Connection.prototype, 'getParsedAccountInfo', async () => {
    if (options.failRpc) throw new Error('internal RPC details');
    return {
      value: {
        owner: options.accountIsMint ? SPL_TOKEN_PROGRAM_ID : PublicKey.default,
        data: options.accountIsMint ? { parsed: { type: 'mint' } } : {},
        lamports: options.lamports ?? 0,
      },
    };
  });
  const accounts = t.mock.method(Connection.prototype, 'getParsedTokenAccountsByOwner', async (
    _owner: PublicKey, filter: { programId: PublicKey },
  ) => {
    if (filter.programId.equals(SPL_TOKEN_PROGRAM_ID)) return { value: options.spl ?? [] };
    assert.ok(filter.programId.equals(TOKEN_2022_PROGRAM_ID));
    return { value: options.token2022 ?? [] };
  });
  const quoteBatches: string[][] = [];
  t.mock.method(axios, 'get', async (url: string) => {
    const mints = decodeURIComponent(new URL(url).pathname.split('/').at(-1)!).split(',');
    quoteBatches.push(mints);
    if (options.failQuoteFor && mints.includes(options.failQuoteFor)) throw new Error('internal quote details');
    return { data: { data: mints.filter((mint) => options.prices?.[mint] !== undefined).map((mint) => ({
      attributes: { address: mint, symbol: 'TEST', name: 'Test token', price_usd: options.prices![mint] },
    })) } };
  });
  return { rpc, accounts, quoteBatches };
}

function call(body: unknown = { wallet }, headers: Record<string, string> = {}) {
  return POST(new Request(endpoint, {
    method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', ...headers },
  }));
}

async function readPortfolio(response: Response): Promise<TrackedPortfolio> {
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  return response.json();
}

test('combines SOL, SPL and Token-2022 balances without counting native SOL as wrapped SOL', async (t) => {
  const mocks = mockProviders(t, {
    lamports: 2_000_000_000,
    spl: [tokenAccount(regularMint, '125', 2), tokenAccount(regularMint, '75', 2), tokenAccount(wrappedSol, '500000000', 9)],
    token2022: [tokenAccount(unknownMint, '100', 2), tokenAccount(wholeUnitMint, '1', 0)],
    prices: { [wrappedSol]: '100', [regularMint]: '6', [wholeUnitMint]: '15', [unknownMint]: 'Infinity' },
  });
  const result = await readPortfolio(await call({ wallet: ` ${wallet} ` }));
  assert.deepEqual(result.positions.map(({ mint, amount, valueUsd }) => [mint, amount, valueUsd]), [
    [null, 2, 200], [wrappedSol, 0.5, 50], [wholeUnitMint, 1, 15], [regularMint, 2, 12], [unknownMint, 1, null],
  ]);
  assert.equal(result.pricedValueUsd, 277);
  assert.equal(result.pricedCount, 4);
  assert.equal(result.positionCount, 5);
  assert.ok(result.quotesUpdatedAt);
  assert.equal(mocks.quoteBatches.flat().filter((mint) => mint === wrappedSol).length, 1);
  assert.equal(mocks.accounts.mock.callCount(), 2);
  assert.equal(mocks.rpc.mock.calls[0]?.arguments[0]?.toBase58(), wallet);
  const auditHoldings = await scanSolanaWalletTokenHoldings(wallet);
  assert.ok(!auditHoldings.some(({ mint }) => mint === wholeUnitMint));
  assert.equal(mocks.rpc.mock.callCount(), 1, 'tracker and audit reuse the balance snapshot');
});

test('returns an empty portfolio without requesting market data', async (t) => {
  const mocks = mockProviders(t);
  const result = await readPortfolio(await call());
  assert.deepEqual(result.positions, []);
  assert.equal(result.positionCount, 0);
  assert.equal(result.pricedValueUsd, null);
  assert.equal(result.quotesUpdatedAt, null);
  assert.deepEqual(mocks.quoteBatches, []);
});

test('retains balances and successful quotes when a provider batch fails', async (t) => {
  const mints = Array.from({ length: 31 }, (_, index) => address(index + 30));
  mockProviders(t, {
    spl: mints.map((mint) => tokenAccount(mint, '100', 2)),
    failQuoteFor: mints[30],
    prices: { [mints[0]]: '2' },
  });
  const result = await readPortfolio(await call());
  assert.equal(result.positions.length, 31);
  assert.equal(result.pricedCount, 1);
  assert.equal(result.pricedValueUsd, 2);
  assert.equal(result.positions.find(({ mint }) => mint === mints[30])?.valueUsd, null);
  assert.equal(result.quotesUnavailable, true);
});

test('skips an all-unpriced quote timestamp and does not report an estimated zero', async (t) => {
  mockProviders(t, { spl: [tokenAccount(regularMint, '100', 2)], prices: { [regularMint]: '0' } });
  const result = await readPortfolio(await call());
  assert.equal(result.positions[0].priceUsd, null);
  assert.equal(result.pricedValueUsd, null);
  assert.equal(result.quotesUpdatedAt, null);
  assert.equal(result.quotesUnavailable, false);
});

test('retains holdings when every quote request fails', async (t) => {
  mockProviders(t, { lamports: 1_000_000_000, failQuoteFor: wrappedSol });
  const result = await readPortfolio(await call());
  assert.equal(result.positions.length, 1);
  assert.equal(result.positions[0].amount, 1);
  assert.equal(result.positions[0].valueUsd, null);
  assert.equal(result.quotesUpdatedAt, null);
  assert.equal(result.quotesUnavailable, true);
});

test('caps quote requests and displayed positions while keeping coverage counts', async (t) => {
  const mints = Array.from({ length: 260 }, (_, index) => address(index + 100));
  const mocks = mockProviders(t, {
    lamports: 1_000_000_000,
    spl: mints.map((mint, index) => tokenAccount(mint, index < 30 ? '1' : '100', index < 30 ? 0 : 2)),
  });
  const result = await readPortfolio(await call());
  assert.equal(result.positionCount, 261);
  assert.equal(result.positions.length, 250);
  assert.equal(result.quoteCoverageLimited, true);
  assert.deepEqual(mocks.quoteBatches.map((batch) => batch.length), [30, 30, 30]);
  assert.equal(mocks.quoteBatches[0][0], wrappedSol);
  assert.ok(!mocks.quoteBatches.flat().includes(mints[0]), 'decimal token balances get quote priority');
});

test('rejects invalid requests before contacting providers', async (t) => {
  const { rpc, accounts, quoteBatches } = mockProviders(t);
  assert.equal((await call({ wallet: 'not-a-wallet' })).status, 400);
  assert.equal((await call({ wallet: 123 })).status, 400);
  assert.equal((await call({ wallet: 'a'.repeat(600) })).status, 413);
  assert.equal((await call({ wallet }, { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await call({ wallet }, { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
  assert.equal(rpc.mock.callCount(), 0);
  assert.equal(accounts.mock.callCount(), 0);
  assert.equal(quoteBatches.length, 0);
});

test('reports a token mint as a validation error', async (t) => {
  const mocks = mockProviders(t, { accountIsMint: true });
  const response = await call();
  assert.equal(response.status, 422);
  assert.match((await response.json()).error, /token mint/i);
  assert.equal(mocks.quoteBatches.length, 0);
});

test('reports an RPC failure without leaking provider details', async (t) => {
  const mocks = mockProviders(t, { failRpc: true });
  const response = await call();
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.doesNotMatch((await response.json()).error, /internal RPC details/);
  assert.equal(mocks.quoteBatches.length, 0);
});
