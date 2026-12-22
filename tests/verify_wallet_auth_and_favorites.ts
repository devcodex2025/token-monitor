import { localDatabase } from './localDatabase';
const cleanup = await localDatabase();
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import nacl from 'tweetnacl';
import bs58 from 'bs58';

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'token-monitor-auth-'));
const originalDirectory = process.cwd();
process.chdir(directory);
const authDb = await import('../lib/authDb');
const { authorizeWallet: authorize } = await import('../lib/walletAuth');
const key = nacl.sign.keyPair();
const wallet = bs58.encode(key.publicKey);
const challenge = await authDb.createWalletNonce(wallet);
const sign = (message: string) => bs58.encode(nacl.sign.detached(new TextEncoder().encode(message), key.secretKey));
try {
  assert.equal(await authorize({ address: wallet, nonce: 'wrong', signature: sign(challenge.message) }), null);
  assert.equal(await authorize({ address: wallet, nonce: challenge.nonce, signature: bs58.encode(new Uint8Array([1])) }), null);
  const user = await authorize({ address: wallet, nonce: challenge.nonce, signature: sign(challenge.message) });
  assert.ok(user?.id, 'valid signed challenge creates a user');
  assert.equal(await authorize({ address: wallet, nonce: challenge.nonce, signature: sign(challenge.message) }), null, 'challenge cannot be replayed');
  const second = await authDb.upsertAuthUser({ provider: 'solana', providerSubject: 'another-wallet' });
  const firstItem = { assetId: 'mint-a', note: 'first', addedAt: '2026-01-01T00:00:00.000Z' };
  await authDb.mergeFavorites(user.id, [firstItem]);
  await authDb.mergeFavorites(user.id, [{ ...firstItem, note: 'guest duplicate' }, { ...firstItem, assetId: 'mint-b' }]);
  assert.equal((await authDb.listFavorites(user.id)).length, 2);
  assert.equal((await authDb.listFavorites(user.id)).find((item) => item.assetId === 'mint-a')?.note, 'first');
  assert.deepEqual(await authDb.listFavorites(second.id), []);
  assert.equal(await authDb.removeFavorite(second.id, 'mint-a'), false);
  assert.equal((await authDb.listFavorites(user.id)).length, 2);
  console.log('Wallet signatures, nonce replay, favorite merge and ownership checks passed');
} finally {
  process.chdir(originalDirectory);
  await cleanup();
  fs.rmSync(directory, { recursive: true, force: true });
}
