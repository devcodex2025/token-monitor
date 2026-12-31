import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Keypair, PublicKey, TransactionInstruction, type AccountInfo } from '@solana/web3.js';
import { AccountLayout, ACCOUNT_SIZE, AccountState, createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID } from '@solana/spl-token';
import { prepareJupiterBuildRequest } from '../lib/jupiterBuildRequest';
import { SWAP_FEE_AUTHORITY } from '../lib/jupiterFeePolicy';

const now = 1_800_000_000_000;
const usdc = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const sol = 'So11111111111111111111111111111111111111112';
const feeAccount = new PublicKey(Uint8Array.from({ length: 32 }, (_, index) => index + 1)).toBase58();
const input = { inputMint: usdc, outputMint: sol, taker: SWAP_FEE_AUTHORITY, amount: '100000000', slippageBps: 50 };
const configured = { mint: usdc, address: feeAccount };
function snapshot() {
  const data = Buffer.alloc(ACCOUNT_SIZE);
  AccountLayout.encode({ mint: new PublicKey(usdc), owner: new PublicKey(SWAP_FEE_AUTHORITY), amount: 0n,
    delegateOption: 0, delegate: PublicKey.default, state: AccountState.Initialized,
    isNativeOption: 0, isNative: 0n, delegatedAmount: 0n, closeAuthorityOption: 0, closeAuthority: PublicKey.default }, data);
  const info: AccountInfo<Buffer> = { data, owner: TOKEN_PROGRAM_ID, executable: false, lamports: 2039280, rentEpoch: 0 };
  return { cluster: 'mainnet-beta', address: feeAccount, observedAt: now - 1000, contextSlot: 123, info };
}
test('prepared request pins endpoint,ExactIn,v0 and approved server fee', () => {
  const prepared = prepareJupiterBuildRequest(input, configured, snapshot(), now);
  const url = new URL(prepared.url);
  assert.equal(url.origin, 'https://api.jup.ag');
  assert.equal(url.pathname, '/swap/v2/build');
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    inputMint: usdc, outputMint: sol, taker: SWAP_FEE_AUTHORITY, amount: '100000000', slippageBps: '50',
    transactionVersion: '0', platformFeeBps: '50', feeAccount,
  });
  assert.equal(prepared.feeMint, usdc);
  assert.equal(prepared.requiresTransactionReview, true);
  assert.equal(prepared.feeAccountContextSlot, 123);
  assert.equal(prepared.requiredSwapMode, 'ExactIn');
  assert.equal(Object.isFrozen(prepared), true);
});
test('client cannot override fees,recipient,network,version or request destination', () => {
  for (const extra of [{ platformFeeBps: 0 }, { feeAccount: sol }, { recipient: sol }, { cluster: 'devnet' },
    { transactionVersion: 1 }, { url: 'https://example.invalid' }, { payer: sol }, { apiKey: 'fake' }]) {
    assert.throws(() => prepareJupiterBuildRequest({ ...input, ...extra }, configured, snapshot(), now));
  }
});
test('amounts are exact positive u64 strings and input-fee dust is rejected', () => {
  for (const amount of ['0', '-1', '1.5', '1e8', '001', '18446744073709551616', '199', 100000000, null]) {
    assert.throws(() => prepareJupiterBuildRequest({ ...input, amount }, configured, snapshot(), now));
  }
  const amount = '18446744073709551615';
  assert.equal(new URL(prepareJupiterBuildRequest({ ...input, amount }, configured, snapshot(), now).url).searchParams.get('amount'), amount);
});
test('canonical distinct mints,taker and bounded explicit integer slippage are required', () => {
  for (const value of [null, [], {}, { ...input, inputMint: 'bad' }, { ...input, outputMint: usdc },
    { ...input, taker: 'z'.repeat(32) }, { ...input, slippageBps: 501 }, { ...input, slippageBps: -1 },
    { ...input, slippageBps: '50' }, { ...input, slippageBps: 1.5 }, { ...input, slippageBps: NaN }]) {
    assert.throws(() => prepareJupiterBuildRequest(value, configured, snapshot(), now));
  }
  for (const slippageBps of [0, 500]) assert.ok(prepareJupiterBuildRequest({ ...input, slippageBps }, configured, snapshot(), now));
});
test('missing,stale,future,wrong-network or malformed RPC snapshots block preparation', () => {
  assert.throws(() => prepareJupiterBuildRequest(input, undefined, snapshot(), now));
  assert.throws(() => prepareJupiterBuildRequest(input, configured, undefined, now));
  for (const override of [{ observedAt: now - 15000 }, { observedAt: now + 1 }, { observedAt: NaN },
    { cluster: 'devnet' }, { contextSlot: 0 }, { contextSlot: 1.5 }, { address: sol }, { info: null }]) {
    assert.throws(() => prepareJupiterBuildRequest(input, configured, { ...snapshot(), ...override }, now));
  }
  assert.throws(() => prepareJupiterBuildRequest(input, configured, snapshot(), Infinity));
});

test('missing fee ATA is accepted only with the exact idempotent USDC creation instruction', () => {
  const authority = new PublicKey(SWAP_FEE_AUTHORITY);
  const mint = new PublicKey(usdc);
  const taker = new PublicKey(sol);
  const ata = getAssociatedTokenAddressSync(mint,authority);
  const feeConfig = {mint:usdc,address:ata.toBase58()};
  const missing = {...snapshot(),address:feeConfig.address,info:null};
  const order = {...input,taker:taker.toBase58()};
  const creation = createAssociatedTokenAccountIdempotentInstruction(taker,ata,authority,mint);
  const prepared = prepareJupiterBuildRequest(order,feeConfig,missing,now,creation);
  assert.equal(new URL(prepared.url).searchParams.get('feeAccount'),feeConfig.address);
  assert.throws(()=>prepareJupiterBuildRequest(order,feeConfig,missing,now));
  assert.throws(()=>prepareJupiterBuildRequest(order,feeConfig,{...missing,contextSlot:0},now,creation));
  assert.throws(()=>prepareJupiterBuildRequest(order,feeConfig,{...missing,info:snapshot().info},now,creation));
  assert.throws(()=>prepareJupiterBuildRequest(order,configured,missing,now,creation));
  for (const instruction of [
    new TransactionInstruction({...creation,data:Buffer.from([0])}),
    new TransactionInstruction({...creation,keys:creation.keys.map((key,index)=>index===2 ? {...key,pubkey:taker} : key)}),
    createAssociatedTokenAccountIdempotentInstruction(authority,ata,authority,mint),
  ]) assert.throws(()=>prepareJupiterBuildRequest(order,feeConfig,missing,now,instruction));
});
test('output-mint fee preparation does not claim an amount or receipt before quote validation', () => {
  const prepared = prepareJupiterBuildRequest({ ...input, inputMint: sol, outputMint: usdc }, configured, snapshot(), now);
  assert.equal(prepared.feeMint, usdc);
  assert.equal(prepared.requiresTransactionReview, true);
  assert.equal('feeAmount' in prepared, false);
  assert.equal('transaction' in prepared, false);
});

test('missing WSOL fee ATA is accepted only with the exact idempotent WSOL creation instruction', () => {
  const authority = new PublicKey(SWAP_FEE_AUTHORITY);
  const wsolMint = new PublicKey(sol);
  const taker = Keypair.generate().publicKey;
  const wsolAta = getAssociatedTokenAddressSync(wsolMint, authority);
  const feeConfig = { mint: sol, address: wsolAta.toBase58() };
  const missing = { ...snapshot(), address: feeConfig.address, info: null };
  const order = { inputMint: sol, outputMint: usdc, taker: taker.toBase58(), amount: '100000000', slippageBps: 50 };
  const creation = createAssociatedTokenAccountIdempotentInstruction(taker, wsolAta, authority, wsolMint);
  const prepared = prepareJupiterBuildRequest(order, feeConfig, missing, now, creation);
  assert.equal(new URL(prepared.url).searchParams.get('feeAccount'), feeConfig.address);
  assert.equal(prepared.feeMint, sol);
  assert.throws(() => prepareJupiterBuildRequest(order, { mint: usdc, address: feeConfig.address }, missing, now, creation));
  assert.throws(() => prepareJupiterBuildRequest({ ...order, inputMint: usdc, outputMint: sol }, feeConfig, missing, now, creation));
});
