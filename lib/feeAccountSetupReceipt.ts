import bs58 from 'bs58';
import { PublicKey } from '@solana/web3.js';
import { SetupFlowError, type SetupReceipt } from './feeAccountSetupFlow';
import { SWAP_FEE_AUTHORITY } from './jupiterFeePolicy';

/** Untrusted browser storage is never rendered before bounded schema validation. */
export function parseSetupReceipt(raw: string): SetupReceipt {
  try {
    if (typeof raw !== 'string' || raw.length > 1024) throw new Error();
    const value = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 4 ||
        Object.keys(value).some(key => !['signature', 'blockhash', 'lastValidBlockHeight', 'payer'].includes(key)) ||
        value.payer !== SWAP_FEE_AUTHORITY || typeof value.signature !== 'string' || value.signature.length > 88 ||
        bs58.decode(value.signature).length !== 64 || bs58.encode(bs58.decode(value.signature)) !== value.signature ||
        typeof value.blockhash !== 'string' || value.blockhash.length > 44 || new PublicKey(value.blockhash).toBase58() !== value.blockhash ||
        !Number.isSafeInteger(value.lastValidBlockHeight) || value.lastValidBlockHeight <= 0) throw new Error();
    return Object.freeze({ signature: value.signature, blockhash: value.blockhash,
      lastValidBlockHeight: value.lastValidBlockHeight, payer: value.payer });
  } catch { throw new SetupFlowError('Stored setup receipt is invalid. Preserve it for manual reconciliation; new setup is blocked.'); }
}

export function sameSetupReceipt(left: SetupReceipt, right: SetupReceipt) {
  return left.signature === right.signature && left.blockhash === right.blockhash &&
    left.lastValidBlockHeight === right.lastValidBlockHeight && left.payer === right.payer;
}

export function readSetupReceipt(storage: Pick<Storage, 'getItem'>, key: string) {
  const raw = storage.getItem(key);
  return raw === null ? null : parseSetupReceipt(raw);
}

/** Caller must hold the same cross-tab lock used for signing/submission. */
export function removeSetupReceipt(storage: Pick<Storage, 'getItem' | 'removeItem'>, key: string, expected: SetupReceipt) {
  const stored = readSetupReceipt(storage, key);
  if (stored && !sameSetupReceipt(stored, expected)) {
    throw new SetupFlowError('Setup receipt changed in another tab. Check the current receipt first.', stored);
  }
  if (stored) storage.removeItem(key);
}
