import { PublicKey, type AccountInfo, type TransactionInstruction } from '@solana/web3.js';
import { createAssociatedTokenAccountIdempotentInstruction, getAssociatedTokenAddressSync } from '@solana/spl-token';
import { APPROVED_SWAP_FEE_BPS, calculateSwapFeeUnits, resolveSwapFeePolicy, SWAP_FEE_AUTHORITY, SWAP_FEE_USDC_MINT, SWAP_FEE_WSOL_MINT } from './jupiterFeePolicy';

export const MAX_SWAP_SLIPPAGE_BPS = 500;
export const MAX_FEE_ACCOUNT_AGE_MS = 15000;
const maxUnits = 18_446_744_073_709_551_615n;
const fields = ['inputMint', 'outputMint', 'taker', 'amount', 'slippageBps'];
const preparations = new WeakSet<object>();

export class JupiterBuildRequestError extends Error {}

function address(value: unknown): string {
  try {
    if (typeof value !== 'string' || new PublicKey(value).toBase58() !== value) throw new Error('Invalid key');
    return value;
  } catch {
    throw new JupiterBuildRequestError('Use canonical Solana addresses for the swap.');
  }
}

export interface FeeAccountSnapshot {
  cluster: string;
  address: string;
  observedAt: number;
  contextSlot: number;
  info: AccountInfo<Buffer> | null;
}

function verifyFeeAccountCreation(inputMint: string, taker: string,
  configured: { mint: string; address: string } | undefined, snapshot: FeeAccountSnapshot,
  instruction: TransactionInstruction) {
  const authority = new PublicKey(SWAP_FEE_AUTHORITY);
  const supportedMint = inputMint === SWAP_FEE_USDC_MINT.toBase58() ? SWAP_FEE_USDC_MINT
    : inputMint === SWAP_FEE_WSOL_MINT.toBase58() ? SWAP_FEE_WSOL_MINT : null;
  if (!supportedMint) throw new JupiterBuildRequestError('The fee account creation does not match the checkout policy.');
  const ata = getAssociatedTokenAddressSync(supportedMint, authority);
  const mint = supportedMint.toBase58();
  const feeAccount = ata.toBase58();
  const expected = createAssociatedTokenAccountIdempotentInstruction(new PublicKey(taker), ata, authority, supportedMint);
  if (snapshot.info !== null || configured?.mint !== mint ||
      configured.address !== feeAccount || snapshot.address !== feeAccount ||
      !instruction.programId.equals(expected.programId) || !instruction.data.equals(expected.data) ||
      instruction.keys.length !== expected.keys.length || !expected.keys.every((key, index) => {
        const actual = instruction.keys[index];
        return actual.pubkey.equals(key.pubkey) && actual.isSigner === key.isSigner && actual.isWritable === key.isWritable;
      })) throw new JupiterBuildRequestError('The fee account creation does not match the checkout policy.');
  return { platformFeeBps: APPROVED_SWAP_FEE_BPS, feeAccount, feeMint: mint };
}

/**
 * Server-side preparation only. Config and snapshot must come from trusted
 * operator/RPC code, not a request body. No quote, fetch, signing or execution.
 * Snapshot clock/cluster labels are caller assertions, not RPC authentication.
 */
export function prepareJupiterBuildRequest(
  input: unknown,
  configured: { mint: string; address: string } | undefined,
  snapshot: FeeAccountSnapshot | undefined,
  now = Date.now(),
  feeAccountCreation?: TransactionInstruction,
) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).length !== fields.length || Object.keys(input).some(field => !fields.includes(field))) {
    throw new JupiterBuildRequestError('Invalid swap request fields.');
  }
  const value = input as Record<string, unknown>;
  const inputMint = address(value.inputMint);
  const outputMint = address(value.outputMint);
  const taker = address(value.taker);
  if (inputMint === outputMint) throw new JupiterBuildRequestError('Choose two different swap assets.');
  if (typeof value.amount !== 'string' || !/^[1-9]\d{0,19}$/.test(value.amount) || BigInt(value.amount) > maxUnits) {
    throw new JupiterBuildRequestError('Use a positive u64 amount in native token units.');
  }
  const slippageBps = value.slippageBps;
  if (typeof slippageBps !== 'number' || !Number.isSafeInteger(slippageBps) || slippageBps < 0 || slippageBps > MAX_SWAP_SLIPPAGE_BPS) {
    throw new JupiterBuildRequestError('Slippage must be an integer from 0 to 500 basis points.');
  }
  if (!snapshot || !Number.isSafeInteger(now) || now <= 0 ||
      snapshot.cluster !== 'mainnet-beta' || !Number.isSafeInteger(snapshot.observedAt) ||
      snapshot.observedAt <= 0 || snapshot.observedAt > now || now - snapshot.observedAt >= MAX_FEE_ACCOUNT_AGE_MS ||
      !Number.isSafeInteger(snapshot.contextSlot) || snapshot.contextSlot <= 0) {
    throw new JupiterBuildRequestError('A fresh mainnet fee-account read is required.');
  }
  const policy = feeAccountCreation
    ? verifyFeeAccountCreation(inputMint, taker, configured, snapshot, feeAccountCreation)
    : resolveSwapFeePolicy({ inputMint, outputMint }, configured, snapshot);
  if (policy.feeMint === inputMint) calculateSwapFeeUnits(BigInt(value.amount));
  // Output-denominated dust and actual fee application require the response and
  // instruction review. Do not derive an output fee from the input amount.
  const params = new URLSearchParams({
    inputMint, outputMint, taker, amount: value.amount, slippageBps: String(slippageBps),
    transactionVersion: '0',
    platformFeeBps: String(policy.platformFeeBps), feeAccount: policy.feeAccount,
  });
  const prepared = Object.freeze({
    url: `https://api.jup.ag/swap/v2/build?${params}`,
    feeMint: policy.feeMint,
    feeAccountContextSlot: snapshot.contextSlot,
    feeAccountObservedAt: snapshot.observedAt,
    requiredSwapMode: 'ExactIn' as const,
    requiresTransactionReview: true as const,
  });
  preparations.add(prepared);
  return prepared;
}

/** Reject deserialized/client-forged preparations at the provider boundary. */
export function isJupiterBuildPreparation(value: unknown): value is ReturnType<typeof prepareJupiterBuildRequest> {
  return typeof value === 'object' && value !== null && preparations.has(value);
}
