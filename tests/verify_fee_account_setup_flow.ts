import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PublicKey, VersionedTransaction } from '@solana/web3.js';
import { ACCOUNT_SIZE, AccountLayout, AccountState, TOKEN_PROGRAM_ID } from '@solana/spl-token';
import bs58 from 'bs58';
import { MAINNET_GENESIS, prepareOperatorSetup, submitOperatorSetup, checkOperatorSetup, SetupFlowError, type SetupRpc, type SetupReceipt } from '../lib/feeAccountSetupFlow';
import { SWAP_FEE_AUTHORITY } from '../lib/jupiterFeePolicy';

function fixture() {
  const mints = ['EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'So11111111111111111111111111111111111111112'];
  let ready = false; let wallet: string | undefined = SWAP_FEE_AUTHORITY; let clock = 1_800_000_000_000; let current = true;
  const calls: string[] = [];
  const signature = bs58.encode(new Uint8Array(64).fill(1)); // Deliberately fake fixture signature, never sent to a network.
  const blockhash = new PublicKey(new Uint8Array(32).fill(7)).toBase58();
  const info = (mint: string) => {
    const data = Buffer.alloc(ACCOUNT_SIZE);
    AccountLayout.encode({ mint: new PublicKey(mint), owner: new PublicKey(SWAP_FEE_AUTHORITY), amount: 0n,
      delegateOption: 0, delegate: PublicKey.default, state: AccountState.Initialized,
      isNativeOption: 0, isNative: 0n, delegatedAmount: 0n, closeAuthorityOption: 0, closeAuthority: PublicKey.default }, data);
    return { data, owner: TOKEN_PROGRAM_ID, executable: false, lamports: 800000, rentEpoch: 0 };
  };
  const rpc: SetupRpc = {
    async getGenesisHash() { calls.push('genesis'); return MAINNET_GENESIS; },
    async getLatestBlockhash() { return { blockhash, lastValidBlockHeight: 1000 }; },
    async getMinimumBalanceForRentExemption() { return 800000; },
    async getMultipleAccountsInfo() { return ready ? mints.map(info) : [null, null]; },
    async getFeeForMessage() { return { value: 5000 }; },
    async simulateTransaction() { calls.push('simulate'); return { value: { err: null } }; },
    async getBlockHeight() { return 900; },
    async isBlockhashValid() { return { value: false }; },
    async sendRawTransaction(bytes, options) {
      calls.push('send'); assert.deepEqual(options, { skipPreflight: false, maxRetries: 0 });
      assert.ok(VersionedTransaction.deserialize(bytes).signatures[0].some(byte => byte !== 0)); ready = true; return signature;
    },
    async confirmTransaction() { calls.push('confirm'); return { value: { err: null } }; },
    async getSignatureStatuses() { calls.push('status'); return { value: [{ err: null, confirmationStatus: 'confirmed' }] }; },
  };
  const identity = { wallet: () => wallet, isCurrent: () => current };
  const sign = async (tx: VersionedTransaction) => { calls.push('sign'); tx.signatures[0] = new Uint8Array(64).fill(1); return tx; };
  return { rpc, identity, sign, calls, signature, blockhash, now: () => clock, ready: () => { ready = true; },
    switchWallet: () => { wallet = undefined; }, invalidate: () => { current = false; }, advance: () => { clock += 31000; } };
}
test('current cost,simulation,explicit signing,persist-before-single-send and account readback', async () => {
  const f = fixture();
  const draft = await prepareOperatorSetup(f.rpc, f.identity, f.now);
  assert.equal(draft.maximumCost, '1605000');
  assert.equal(draft.missing, 2);
  assert.equal(f.calls.includes('sign'), false);
  const receipt = await submitOperatorSetup(draft, f.rpc, f.identity, f.sign, () => f.calls.push('persist'), f.now);
  assert.equal(receipt.signature, f.signature);
  assert.equal(f.calls.filter(call => call === 'send').length, 1);
  assert.ok(f.calls.indexOf('persist') < f.calls.indexOf('send'));
  assert.equal(await checkOperatorSetup(f.rpc, f.identity, receipt), 'confirmed');
});
test('wrong network and failed simulation cannot reach signing', async () => {
  const wrong = fixture(); wrong.rpc.getGenesisHash = async () => 'devnet';
  await assert.rejects(() => prepareOperatorSetup(wrong.rpc, wrong.identity, wrong.now), SetupFlowError);
  const failed = fixture(); failed.rpc.simulateTransaction = async () => ({ value: { err: 'InsufficientFundsForRent' } });
  await assert.rejects(() => prepareOperatorSetup(failed.rpc, failed.identity, failed.now), /simulation failed/);
  assert.equal(failed.calls.includes('sign'), false);
});
test('wallet switch,rejection,tampered message and storage failure never submit', async () => {
  for (const mode of ['switch', 'session', 'reject', 'tamper', 'storage']) {
    const f = fixture(); const draft = await prepareOperatorSetup(f.rpc, f.identity, f.now);
    const signer = async (tx: VersionedTransaction) => {
      if (mode === 'switch') f.switchWallet();
      if (mode === 'session') f.invalidate();
      if (mode === 'reject') throw new Error('PRIVATE_WALLET_DETAIL');
      if (mode === 'tamper') tx.message.recentBlockhash = new PublicKey(new Uint8Array(32).fill(2)).toBase58();
      return f.sign(tx);
    };
    await assert.rejects(() => submitOperatorSetup(draft, f.rpc, f.identity, signer, () => {
      if (mode === 'storage') throw new Error('storage blocked');
    }, f.now));
    assert.equal(f.calls.includes('send'), false, mode);
  }
});
test('expired draft or increased cost cannot request a wallet signature', async () => {
  const expired = fixture(); const draft = await prepareOperatorSetup(expired.rpc, expired.identity, expired.now); expired.advance();
  await assert.rejects(() => submitOperatorSetup(draft, expired.rpc, expired.identity, expired.sign, () => {}, expired.now));
  assert.equal(expired.calls.includes('sign'), false);
  const costly = fixture(); const second = await prepareOperatorSetup(costly.rpc, costly.identity, costly.now);
  costly.rpc.getFeeForMessage = async () => ({ value: 5001 });
  await assert.rejects(() => submitOperatorSetup(second, costly.rpc, costly.identity, costly.sign, () => {}, costly.now), /costs changed/);
  assert.equal(costly.calls.includes('sign'), false);
});
test('expiry during final network check after signing still blocks submission', async () => {
  const f = fixture(); const draft = await prepareOperatorSetup(f.rpc, f.identity, f.now);
  let checks = 0;
  f.rpc.getGenesisHash = async () => { if (++checks === 2) f.advance(); return MAINNET_GENESIS; };
  await assert.rejects(() => submitOperatorSetup(draft, f.rpc, f.identity, f.sign, () => {}, f.now));
  assert.equal(f.calls.includes('send'), false);
});
test('transport timeout preserves a locally derived receipt for read-only reconciliation,not resending', async () => {
  const f = fixture(); const draft = await prepareOperatorSetup(f.rpc, f.identity, f.now);
  let stored: SetupReceipt | undefined;
  f.rpc.sendRawTransaction = async () => { f.calls.push('send'); f.ready(); throw new Error('PRIVATE_RPC_DETAIL'); };
  await assert.rejects(() => submitOperatorSetup(draft, f.rpc, f.identity, f.sign, receipt => { stored = receipt; }, f.now),
    (error: unknown) => error instanceof SetupFlowError && error.pending?.signature === f.signature && !error.message.includes('PRIVATE'));
  assert.ok(stored);
  assert.equal(await checkOperatorSetup(f.rpc, f.identity, stored!), 'confirmed');
  assert.equal(f.calls.filter(call => call === 'send').length, 1);
});
test('existing approved accounts require no setup,signature or send', async () => {
  const f = fixture(); f.ready();
  const draft = await prepareOperatorSetup(f.rpc, f.identity, f.now);
  assert.equal(draft.missing, 0); assert.equal(draft.maximumCost, '0');
  await assert.rejects(() => submitOperatorSetup(draft, f.rpc, f.identity, f.sign, () => {}, f.now));
  assert.equal(f.calls.includes('send'), false); assert.equal(f.calls.includes('sign'), false);
});
test('concurrent submissions of the same preparation cannot request two signatures', async () => {
  const f = fixture(); const draft = await prepareOperatorSetup(f.rpc, f.identity, f.now);
  const results = await Promise.allSettled([1, 2].map(() => submitOperatorSetup(draft, f.rpc, f.identity, f.sign, () => {}, f.now)));
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(f.calls.filter(call => call === 'sign').length, 1);
  assert.equal(f.calls.filter(call => call === 'send').length, 1);
});
test('accounts created by another tab after preparation do not cause another wallet prompt', async () => {
  const f = fixture(); const draft = await prepareOperatorSetup(f.rpc, f.identity, f.now); f.ready();
  await assert.rejects(() => submitOperatorSetup(draft, f.rpc, f.identity, f.sign, () => {}, f.now), /already exist/);
  assert.equal(f.calls.includes('sign'), false); assert.equal(f.calls.includes('send'), false);
});
test('malformed block height fails closed before signing', async () => {
  for (const height of [NaN, Infinity, -1, 1.5]) {
    const f = fixture(); const draft = await prepareOperatorSetup(f.rpc, f.identity, f.now);
    f.rpc.getBlockHeight = async () => height;
    await assert.rejects(() => submitOperatorSetup(draft, f.rpc, f.identity, f.sign, () => {}, f.now));
    assert.equal(f.calls.includes('sign'), false); assert.equal(f.calls.includes('send'), false);
  }
});
test('expiry during the final block-height RPC cannot reach persistence or send', async () => {
  const f = fixture(); const draft = await prepareOperatorSetup(f.rpc, f.identity, f.now); let heights = 0;
  f.rpc.getBlockHeight = async () => { if (++heights === 4) f.advance(); return 900; };
  await assert.rejects(() => submitOperatorSetup(draft, f.rpc, f.identity, f.sign, () => { f.calls.push('persist'); }, f.now));
  assert.equal(f.calls.includes('persist'), false); assert.equal(f.calls.includes('send'), false);
});

test('dropped receipt stays pending until finalized height exceeds its exact lifetime', async () => {
  const f = fixture();
  const receipt = { signature: f.signature, blockhash: f.blockhash, lastValidBlockHeight: 1000, payer: SWAP_FEE_AUTHORITY };
  f.rpc.getSignatureStatuses = async () => ({ value: [null] });
  let height = 1000;
  f.rpc.getBlockHeight = async commitment => { assert.equal(commitment, 'finalized'); return height; };
  assert.equal(await checkOperatorSetup(f.rpc, f.identity, receipt), 'pending');
  height = 1001;
  assert.equal(await checkOperatorSetup(f.rpc, f.identity, receipt), 'expired');
  assert.equal(f.calls.includes('sign'), false); assert.equal(f.calls.includes('send'), false);
});

test('expiry reconciliation rechecks late status and distinguishes observed accounts from signature confirmation', async () => {
  for (const mode of ['late', 'accounts']) {
    const f = fixture(); const receipt = { signature: f.signature, blockhash: f.blockhash, lastValidBlockHeight: 1000, payer: SWAP_FEE_AUTHORITY };
    f.rpc.getBlockHeight = async () => 1001;
    let reads = 0;
    f.rpc.getSignatureStatuses = async () => ({ value: [++reads === 2 && mode === 'late' ? { err: null, confirmationStatus: 'confirmed' } : null] });
    f.ready();
    assert.equal(await checkOperatorSetup(f.rpc, f.identity, receipt), mode === 'late' ? 'confirmed' : 'accounts_ready');
    assert.equal(reads, 2);
    assert.equal(f.calls.includes('send'), false);
  }
});

test('recovery fails closed on malformed height,receipt,status or account read failure', async () => {
  for (const mode of ['height', 'receipt', 'status', 'accounts', 'session', 'hash-unknown', 'hash-error']) {
    const f = fixture(); const receipt = { signature: f.signature, blockhash: f.blockhash, lastValidBlockHeight: mode === 'receipt' ? -1 : 1000, payer: SWAP_FEE_AUTHORITY };
    f.rpc.getSignatureStatuses = async () => ({ value: mode === 'status' ? [] : [null] });
    f.rpc.getBlockHeight = async () => { if (mode === 'session') f.invalidate(); return mode === 'height' ? NaN : 1001; };
    if (mode === 'accounts') f.rpc.getMultipleAccountsInfo = async () => { throw Error('PRIVATE_RPC_FAILURE'); };
    if (mode === 'hash-unknown') f.rpc.isBlockhashValid = async () => ({ value: undefined as unknown as boolean });
    if (mode === 'hash-error') f.rpc.isBlockhashValid = async () => { throw Error('PRIVATE_RPC_FAILURE'); };
    await assert.rejects(() => checkOperatorSetup(f.rpc, f.identity, receipt));
    assert.equal(f.calls.includes('sign'), false); assert.equal(f.calls.includes('send'), false);
  }
});

test('a processed failure never releases a receipt before confirmed or finalized status', async () => {
  const f = fixture(); const receipt = { signature: f.signature, blockhash: f.blockhash, lastValidBlockHeight: 1000, payer: SWAP_FEE_AUTHORITY };
  f.rpc.getSignatureStatuses = async () => ({ value: [{ err: 'fixture-failed', confirmationStatus: 'processed' }] });
  assert.equal(await checkOperatorSetup(f.rpc, f.identity, receipt), 'pending');
});

test('an active blockhash prevents recovery even when stored height appears expired', async () => {
  const f = fixture(); const receipt = { signature: f.signature, blockhash: f.blockhash, lastValidBlockHeight: 1000, payer: SWAP_FEE_AUTHORITY };
  f.rpc.getSignatureStatuses = async () => ({ value: [null] });
  f.rpc.getBlockHeight = async () => 1001;
  f.rpc.isBlockhashValid = async (hash, options) => { assert.equal(hash, f.blockhash); assert.equal(options.commitment, 'finalized'); return { value: true }; };
  assert.equal(await checkOperatorSetup(f.rpc, f.identity, receipt), 'pending');
  assert.equal(f.calls.includes('send'), false);
});

test('a confirmed hash not yet visible in finalized bank cannot be released', async () => {
  const f = fixture(); const receipt = { signature: f.signature, blockhash: f.blockhash, lastValidBlockHeight: 1, payer: SWAP_FEE_AUTHORITY };
  f.rpc.getSignatureStatuses = async () => ({ value: [null] });
  f.rpc.getBlockHeight = async () => 1001;
  const commitments: string[] = [];
  f.rpc.isBlockhashValid = async (_hash, options) => { commitments.push(options.commitment); return { value: options.commitment === 'confirmed' }; };
  assert.equal(await checkOperatorSetup(f.rpc, f.identity, receipt), 'pending');
  assert.deepEqual(commitments, ['finalized', 'confirmed']);
  assert.equal(f.calls.includes('send'), false);
});
