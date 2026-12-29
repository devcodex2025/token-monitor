/** Offline-only wallet/RPC fixture. No keys, real signatures or network calls. */
import { Buffer } from 'buffer';
import { PublicKey, type VersionedTransaction } from '@solana/web3.js';
import { ACCOUNT_SIZE, AccountLayout, AccountState, TOKEN_PROGRAM_ID } from '@solana/spl-token';
import bs58 from 'bs58';
import { MAINNET_GENESIS, type SetupRpc } from '../../lib/feeAccountSetupFlow';
import { SWAP_FEE_AUTHORITY } from '../../lib/jupiterFeePolicy';

export function mockFeeSetup(mode = 'success') {
  let ready = false;
  const calls: string[] = [];
  const signature = bs58.encode(new Uint8Array(64).fill(1));
  const mints = ['EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'So11111111111111111111111111111111111111112'];
  const info = (mint: string) => {
    const data = Buffer.alloc(ACCOUNT_SIZE);
    AccountLayout.encode({ mint: new PublicKey(mint), owner: new PublicKey(SWAP_FEE_AUTHORITY), amount: 0n,
      delegateOption: 0, delegate: PublicKey.default, state: AccountState.Initialized,
      isNativeOption: 0, isNative: 0n, delegatedAmount: 0n, closeAuthorityOption: 0, closeAuthority: PublicKey.default }, data);
    return { data, owner: TOKEN_PROGRAM_ID, executable: false, lamports: 800000, rentEpoch: 0 };
  };
  const rpc: SetupRpc = {
    async getGenesisHash() { calls.push('genesis'); return mode === 'wrong-network' ? 'devnet' : MAINNET_GENESIS; },
    async getLatestBlockhash() { return { blockhash: new PublicKey(new Uint8Array(32).fill(7)).toBase58(), lastValidBlockHeight: 1000 }; },
    async getMinimumBalanceForRentExemption() { return 800000; },
    async getMultipleAccountsInfo() { return ready ? mints.map(info) : [null, null]; },
    async getFeeForMessage() { return { value: 5000 }; },
    async simulateTransaction() { calls.push('simulate'); return { value: { err: mode === 'simulation-error' ? 'InsufficientFundsForRent' : null } }; },
    async getBlockHeight() { return 900; },
    async isBlockhashValid() { return { value: false }; },
    async sendRawTransaction() { calls.push('send'); ready = true; if (mode === 'pending') throw new Error('Offline timeout fixture'); return signature; },
    async confirmTransaction() { return { value: { err: null } }; },
    async getSignatureStatuses() { calls.push('status'); return { value: [{ err: null, confirmationStatus: 'confirmed' }] }; },
  };
  return { rpc, calls, markReady: () => { ready = true; }, sign: async (tx: VersionedTransaction) => {
    calls.push('sign'); if (mode === 'reject') throw new Error('Offline rejected fixture');
    tx.signatures[0] = new Uint8Array(64).fill(1); return tx;
  } };
}
