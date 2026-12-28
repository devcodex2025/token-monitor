import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PublicKey, SystemProgram, TransactionMessage, VersionedTransaction } from '@solana/web3.js';
import { ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from '@solana/spl-token';
import { SWAP_FEE_AUTHORITY } from '../lib/jupiterFeePolicy';
import { prepareFeeAccountSetup } from '../lib/jupiterFeeAccountSetup';

const context = { blockhash: new PublicKey(Uint8Array.from({ length: 32 }, () => 7)).toBase58(), lastValidBlockHeight: 12345 };
const input = { wallet: SWAP_FEE_AUTHORITY, cluster: 'mainnet-beta' };
const mints = ['EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'So11111111111111111111111111111111111111112'];
test('unsigned setup has exactly two idempotent ATA creations for the approved wallet', () => {
  const plan = prepareFeeAccountSetup(input, context);
  const tx = VersionedTransaction.deserialize(Buffer.from(plan.unsignedTransaction, 'base64'));
  const message = TransactionMessage.decompile(tx.message);
  assert.equal(tx.version, 0);
  assert.equal(tx.signatures.length, 1);
  assert.ok(tx.signatures[0].every(byte => byte === 0));
  assert.equal(message.payerKey.toBase58(), SWAP_FEE_AUTHORITY);
  assert.equal(message.recentBlockhash, context.blockhash);
  assert.equal(message.instructions.length, 2);
  for (const [index, instruction] of message.instructions.entries()) {
    const mint = new PublicKey(mints[index]);
    const ata = getAssociatedTokenAddressSync(mint, new PublicKey(SWAP_FEE_AUTHORITY));
    assert.equal(instruction.programId.toBase58(), ASSOCIATED_TOKEN_PROGRAM_ID.toBase58());
    assert.deepEqual([...instruction.data], [1]);
    assert.deepEqual(instruction.keys.map(key => key.pubkey.toBase58()), [
      SWAP_FEE_AUTHORITY, ata.toBase58(), SWAP_FEE_AUTHORITY, mint.toBase58(),
      SystemProgram.programId.toBase58(), TOKEN_PROGRAM_ID.toBase58(),
    ]);
    assert.equal(plan.accounts[index].tokenAccount, ata.toBase58());
    assert.equal(plan.accounts[index].mint, mints[index]);
  }
  assert.equal(plan.requiresWalletConfirmation, true);
  assert.equal(plan.requiresSimulation, true);
  assert.equal(plan.lastValidBlockHeight, context.lastValidBlockHeight);
  assert.equal(plan.setupOnly, true);
  assert.equal(Object.isFrozen(plan), true);
});
test('wrong wallet,network,arbitrary destination,mint or account override is rejected', () => {
  for (const value of [null, [], {}, { ...input, wallet: context.blockhash }, { ...input, cluster: 'devnet' },
    { ...input, recipient: context.blockhash }, { ...input, mint: mints[0] }, { ...input, feeAccount: context.blockhash },
    { ...input, platformFeeBps: 0 }, { ...input, wallet: 'z'.repeat(32) }]) {
    assert.throws(() => prepareFeeAccountSetup(value, context));
  }
});
test('missing or malformed blockhash lifetime is rejected without a transaction', () => {
  for (const value of [undefined, { ...context, blockhash: 'bad' }, { ...context, lastValidBlockHeight: 0 },
    { ...context, lastValidBlockHeight: 1.5 }, { ...context, lastValidBlockHeight: Infinity }]) {
    assert.throws(() => prepareFeeAccountSetup(input, value));
  }
});
