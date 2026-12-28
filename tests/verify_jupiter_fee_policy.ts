import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PublicKey, SystemProgram, type AccountInfo } from '@solana/web3.js';
import { AccountLayout, AccountState, ACCOUNT_SIZE, TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID } from '@solana/spl-token';
import { APPROVED_SWAP_FEE_BPS, SWAP_FEE_AUTHORITY, calculateSwapFeeUnits, resolveSwapFeePolicy } from '../lib/jupiterFeePolicy';

const usdc = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const sol = 'So11111111111111111111111111111111111111112';
const account = new PublicKey(Uint8Array.from({ length: 32 }, (_, index) => index + 1)).toBase58();
const pair = { inputMint: usdc, outputMint: sol };
const configured = { mint: usdc, address: account };
function fixture(overrides: Record<string, unknown> = {}): AccountInfo<Buffer> {
  const data = Buffer.alloc(ACCOUNT_SIZE);
  AccountLayout.encode({ mint: new PublicKey(usdc), owner: new PublicKey(SWAP_FEE_AUTHORITY), amount: 0n,
    delegateOption: 0, delegate: PublicKey.default, state: AccountState.Initialized,
    isNativeOption: 0, isNative: 0n, delegatedAmount: 0n, closeAuthorityOption: 0, closeAuthority: PublicKey.default,
    ...overrides }, data);
  return { data, owner: TOKEN_PROGRAM_ID, executable: false, lamports: 2039280, rentEpoch: 0 };
}
test('approved fixed fee has exact integer arithmetic for $100 and $1000 USDC', () => {
  assert.equal(APPROVED_SWAP_FEE_BPS, 50);
  assert.equal(SWAP_FEE_AUTHORITY, 'kUMEKAPv1rd2TtnxsJrTvtZ6LDdjK7bmKFF8HzwYi95');
  assert.equal(calculateSwapFeeUnits(100_000_000n), 500_000n);
  assert.equal(calculateSwapFeeUnits(1_000_000_000n), 5_000_000n);
  assert.equal(calculateSwapFeeUnits(201n), 1n);
  assert.equal(calculateSwapFeeUnits(18_446_744_073_709_551_615n), 92_233_720_368_547_758n);
  for (const amount of [0n, -1n, 199n, 18_446_744_073_709_551_616n]) assert.throws(() => calculateSwapFeeUnits(amount));
});
test('policy accepts a valid configured fee account on either side without plan-specific rates', () => {
  const info = fixture();
  for (const input of [pair, { inputMint: sol, outputMint: usdc }]) {
    assert.deepEqual(resolveSwapFeePolicy(input, configured, { address: account, info }), {
      platformFeeBps: 50, feeAccount: account, feeMint: usdc, authority: SWAP_FEE_AUTHORITY,
    });
  }
});
test('missing config/account,wrong snapshot or third mint fails closed', () => {
  assert.throws(() => resolveSwapFeePolicy(pair, undefined, { address: account, info: fixture() }));
  assert.throws(() => resolveSwapFeePolicy(pair, configured, { address: account, info: null }));
  assert.throws(() => resolveSwapFeePolicy(pair, configured, { address: sol, info: fixture() }));
  assert.throws(() => resolveSwapFeePolicy(pair, { ...configured, mint: account }, { address: account, info: fixture() }));
  assert.throws(() => resolveSwapFeePolicy({ inputMint: sol, outputMint: sol }, configured, { address: account, info: fixture() }));
  assert.throws(() => resolveSwapFeePolicy(pair, { mint: usdc, address: SWAP_FEE_AUTHORITY }, { address: SWAP_FEE_AUTHORITY, info: fixture() }));
});
test('wrong program,executable,invalid size and Token2022 accounts are not silently accepted', () => {
  for (const info of [{ ...fixture(), owner: SystemProgram.programId }, { ...fixture(), executable: true },
    { ...fixture(), data: Buffer.alloc(10) }, { ...fixture(), data: Buffer.alloc(ACCOUNT_SIZE + 1) },
    { ...fixture(), owner: TOKEN_2022_PROGRAM_ID }]) {
    assert.throws(() => resolveSwapFeePolicy(pair, configured, { address: account, info }));
  }
});
test('wrong mint/authority,frozen,uninitialized,unknown state and delegated accounts fail closed', () => {
  for (const override of [{ mint: new PublicKey(sol) }, { owner: new PublicKey(sol) },
    { state: AccountState.Uninitialized }, { state: AccountState.Frozen }, { state: 255 },
    { delegateOption: 1, delegate: new PublicKey(sol) }, { delegatedAmount: 1n },
    { closeAuthorityOption: 1, closeAuthority: new PublicKey(sol) }]) {
    assert.throws(() => resolveSwapFeePolicy(pair, configured, { address: account, info: fixture(override) }));
  }
});
