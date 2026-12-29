import assert from 'node:assert/strict';
import { test } from 'node:test';
import bs58 from 'bs58';
import { parseSetupReceipt, readSetupReceipt, removeSetupReceipt } from '../lib/feeAccountSetupReceipt';
import { SWAP_FEE_AUTHORITY } from '../lib/jupiterFeePolicy';

const receipt = { signature: bs58.encode(new Uint8Array(64).fill(1)), blockhash: bs58.encode(new Uint8Array(32).fill(7)),
  lastValidBlockHeight: 1000, payer: SWAP_FEE_AUTHORITY };
test('receipt parser returns only bounded immutable canonical data', () => {
  assert.deepEqual(parseSetupReceipt(JSON.stringify(receipt)), receipt);
  assert.ok(Object.isFrozen(parseSetupReceipt(JSON.stringify(receipt))));
  for (const value of [null, [], 1, { signature: {} }, { ...receipt, extra: 'PRIVATE_VALUE' },
    { ...receipt, payer: receipt.blockhash }, { ...receipt, signature: 'bad' },
    { ...receipt, blockhash: 'bad' }, { ...receipt, lastValidBlockHeight: -1 },
    { ...receipt, lastValidBlockHeight: Number.MAX_SAFE_INTEGER + 1 }]) {
    assert.throws(() => parseSetupReceipt(JSON.stringify(value)), error => error instanceof Error && !error.message.includes('PRIVATE_VALUE'));
  }
  assert.throws(() => parseSetupReceipt(' '.repeat(1025)));
  assert.throws(() => parseSetupReceipt('{'));
});
test('stale settlement cannot delete a different signature or lifetime', () => {
  for (const newer of [{ ...receipt, signature: bs58.encode(new Uint8Array(64).fill(2)) }, { ...receipt, lastValidBlockHeight: 1001 }]) {
    let raw: string | null = JSON.stringify(newer); let removed = false;
    const storage = { getItem: () => raw, removeItem: () => { raw = null; removed = true; } };
    assert.throws(() => removeSetupReceipt(storage, 'fixture', receipt), /receipt changed/);
    assert.equal(removed, false); assert.deepEqual(readSetupReceipt(storage, 'fixture'), newer);
  }
});
test('only matching receipt is removed; malformed or inaccessible storage stays fail closed', () => {
  let raw: string | null = JSON.stringify(receipt);
  const storage = { getItem: () => raw, removeItem: () => { raw = null; } };
  removeSetupReceipt(storage, 'fixture', receipt); assert.equal(raw, null);
  raw = 'null'; assert.throws(() => removeSetupReceipt(storage, 'fixture', receipt)); assert.equal(raw, 'null');
  assert.throws(() => removeSetupReceipt({ getItem: () => JSON.stringify(receipt), removeItem: () => { throw Error('blocked'); } }, 'fixture', receipt));
});
