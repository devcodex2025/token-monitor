import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PublicKey } from '@solana/web3.js';
import { ACCOUNT_SIZE, AccountLayout, AccountState, TOKEN_PROGRAM_ID } from '@solana/spl-token';
import { prepareJupiterBuildRequest } from '../lib/jupiterBuildRequest';
import { SWAP_FEE_AUTHORITY } from '../lib/jupiterFeePolicy';
import { fetchJupiterBuildCandidate } from '../lib/jupiterBuildQuote';

const now = 1_800_000_000_000;
const usdc = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const sol = 'So11111111111111111111111111111111111111112';
const jupiter = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4';
const key = (n: number) => new PublicKey(new Uint8Array(32).fill(n)).toBase58();
function prepared() {
  const data = Buffer.alloc(ACCOUNT_SIZE);
  AccountLayout.encode({ mint: new PublicKey(usdc), owner: new PublicKey(SWAP_FEE_AUTHORITY), amount: 0n,
    delegateOption: 0, delegate: PublicKey.default, state: AccountState.Initialized,
    isNativeOption: 0, isNative: 0n, delegatedAmount: 0n, closeAuthorityOption: 0, closeAuthority: PublicKey.default }, data);
  return prepareJupiterBuildRequest({ inputMint: usdc, outputMint: sol, taker: SWAP_FEE_AUTHORITY, amount: '100000000', slippageBps: 50 },
    { mint: usdc, address: key(9) }, { cluster: 'mainnet-beta', address: key(9), observedAt: now - 1000, contextSlot: 123,
      info: { data, owner: TOKEN_PROGRAM_ID, executable: false, lamports: 800000, rentEpoch: 0 } }, now);
}
function response() {
  return { inputMint: usdc, outputMint: sol, inAmount: '100000000', outAmount: '200000000', otherAmountThreshold: '199000000',
    slippageBps: 50, swapMode: 'ExactIn', transactionVersion: 0, priceImpactPct: '0.001',
    routePlan: [{ swapInfo: { inputMint: usdc, outputMint: sol, inAmount: '100000000', outAmount: '200000000' } }],
    computeBudgetInstructions: [], setupInstructions: [], otherInstructions: [], cleanupInstruction: null, tipInstruction: null,
    swapInstruction: { programId: jupiter, accounts: [{ pubkey: SWAP_FEE_AUTHORITY, isWritable: false, isSigner: true }],
      data: Buffer.alloc(8, 1).toString('base64') },
    addressesByLookupTableAddress: { [key(11)]: [key(12)] },
    blockhashWithMetadata: { blockhash: [...new Uint8Array(32).fill(7)], lastValidBlockHeight: 1000 },
    privateProviderDetail: 'DO_NOT_EXPOSE' };
}
async function fetchCandidate(value: unknown) {
  return fetchJupiterBuildCandidate(prepared(), { fetcher: async () => Response.json(value), now: () => now });
}

test('one bounded response yields an immutable, explicitly non-signable candidate', async () => {
  let calls = 0;
  const candidate = await fetchJupiterBuildCandidate(prepared(), { now: () => now, fetcher: async () => {
    calls++; return Response.json(response());
  } });
  assert.equal(calls, 1);
  assert.equal(candidate.canSign, false);
  assert.equal(candidate.feeApplicationVerified, false);
  assert.equal(candidate.requiresInstructionPolicyReview, true);
  assert.equal(candidate.quote.outAmount, '200000000');
  assert.equal(candidate.instructions.swapInstruction.programId, jupiter);
  assert.ok(Object.isFrozen(candidate.instructions.swapInstruction.accounts[0]));
  assert.ok(Object.isFrozen(candidate.instructions.addressesByLookupTableAddress[key(11)]));
  assert.equal(Reflect.set(candidate.instructions.swapInstruction.accounts[0], 'isSigner', false), false);
  assert.doesNotMatch(JSON.stringify(candidate), /DO_NOT_EXPOSE|privateProviderDetail/);
});

test('reject malformed keys, flags, base64, extra signers and wrong swap program', async () => {
  const patches = [
    { programId: key(4) }, { programId: 'bad' }, { accounts: [] },
    { data: '%%%bad' }, { data: 'AQ' }, { data: '' }, { data: Buffer.alloc(7).toString('base64') },
    { data: Buffer.alloc(1233).toString('base64') },
    { accounts: [{ pubkey: SWAP_FEE_AUTHORITY, isWritable: false, isSigner: 'true' }] },
    { accounts: [{ pubkey: 'bad', isWritable: false, isSigner: true }] },
    { accounts: [{ pubkey: key(5), isWritable: false, isSigner: true }] },
    { accounts: Array.from({ length: 257 }, () => ({ pubkey: key(5), isWritable: false, isSigner: false })) },
  ];
  for (const patch of patches) {
    const value = response(); Object.assign(value.swapInstruction, patch);
    await assert.rejects(() => fetchCandidate(value));
  }
});

test('reject unreviewed tip/other instructions and malformed or oversized collections', async () => {
  const value = response();
  for (const patch of [{ tipInstruction: value.swapInstruction }, { otherInstructions: [value.swapInstruction] },
    { setupInstructions: null }, { computeBudgetInstructions: {} }, { cleanupInstruction: [] },
    { setupInstructions: Array.from({ length: 33 }, () => value.swapInstruction) },
    { computeBudgetInstructions: [value.swapInstruction] }]) {
    await assert.rejects(() => fetchCandidate({ ...value, ...patch }));
  }
});

test('reject unsafe lookup metadata and malformed blockhash lifetime', async () => {
  const value = response();
  for (const patch of [
    { addressesByLookupTableAddress: { bad: [] } },
    { addressesByLookupTableAddress: { [key(1)]: ['bad'] } },
    { addressesByLookupTableAddress: { [key(1)]: Array(257).fill(key(2)) } },
    { addressesByLookupTableAddress: [] },
    { blockhashWithMetadata: { blockhash: Array(31).fill(7), lastValidBlockHeight: 1000 } },
    { blockhashWithMetadata: { blockhash: Array(32).fill(256), lastValidBlockHeight: 1000 } },
    { blockhashWithMetadata: { blockhash: Array(32).fill(7), lastValidBlockHeight: NaN } },
    { blockhashWithMetadata: { blockhash: Array(32).fill(7), lastValidBlockHeight: -1 } },
  ]) await assert.rejects(() => fetchCandidate({ ...value, ...patch }));
});

test('candidate still rejects tampered quotes, forged preparations and provider failures', async () => {
  await assert.rejects(() => fetchCandidate({ ...response(), inAmount: '1' }));
  let calls = 0;
  await assert.rejects(() => fetchJupiterBuildCandidate({ ...prepared() }, { fetcher: async () => { calls++; return Response.json(response()); } }));
  assert.equal(calls, 0);
  await assert.rejects(() => fetchJupiterBuildCandidate(prepared(), { now: () => now, fetcher: async () => new Response(null, { status: 503 }) }));
});

test('preserves setup,compute and cleanup order without approving their semantics', async () => {
  const value = response();
  const compute = { programId: 'ComputeBudget111111111111111111111111111111', accounts: [], data: 'AgEAAAA=' };
  const setup = { programId: TOKEN_PROGRAM_ID.toBase58(), accounts: [], data: 'EQ==' };
  const candidate = await fetchCandidate({ ...value, computeBudgetInstructions: [compute], setupInstructions: [setup], cleanupInstruction: setup });
  assert.equal(candidate.instructions.computeBudgetInstructions[0].data, compute.data);
  assert.equal(candidate.instructions.setupInstructions[0].programId, TOKEN_PROGRAM_ID.toBase58());
  assert.equal(candidate.instructions.cleanupInstruction?.data, setup.data);
  assert.equal(candidate.canSign, false);
  assert.equal(candidate.requiresInstructionPolicyReview, true);
  assert.equal(candidate.feeApplicationVerified, false);
});

test('aggregate size limits and foreign signers apply across setup and cleanup too', async () => {
  const value = response();
  const foreign = { ...value.swapInstruction, accounts: [{ pubkey: key(5), isWritable: true, isSigner: true }] };
  await assert.rejects(() => fetchCandidate({ ...value, setupInstructions: [foreign] }));
  await assert.rejects(() => fetchCandidate({ ...value, cleanupInstruction: foreign }));
  const large = { ...value.swapInstruction, data: Buffer.alloc(700).toString('base64') };
  await assert.rejects(() => fetchCandidate({ ...value, setupInstructions: [large], cleanupInstruction: large }));
  await assert.rejects(() => fetchCandidate({ ...value, addressesByLookupTableAddress: {
    [key(10)]: Array(256).fill(key(2)), [key(11)]: Array(256).fill(key(3)),
    [key(12)]: Array(256).fill(key(4)), [key(13)]: [key(5)],
  } }));
  await fetchCandidate({ ...value, addressesByLookupTableAddress: {
    [key(10)]: Array(256).fill(key(2)), [key(11)]: Array(256).fill(key(3)), [key(12)]: Array(256).fill(key(4)),
  } });
});

test('rejects nine lookup tables even if all are short', async () => {
  const value = response();
  await assert.rejects(() => fetchCandidate({ ...value, addressesByLookupTableAddress: {
    ...Object.fromEntries(Array.from({length:9},(_,i)=>[key(i+1),[key(15)]])),
  } }));
});
