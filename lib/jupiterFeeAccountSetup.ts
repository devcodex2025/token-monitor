import { Buffer } from 'buffer';
import { PublicKey, TransactionMessage, VersionedTransaction } from '@solana/web3.js';
import { createAssociatedTokenAccountIdempotentInstruction, getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID } from '@solana/spl-token';
import { SWAP_FEE_AUTHORITY } from './jupiterFeePolicy';
import { ensureSolanaBuffer } from './solanaBuffer';

const feeMints = [
  { symbol: 'USDC', mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' },
  { symbol: 'WSOL', mint: 'So11111111111111111111111111111111111111112' },
] as const;

export class FeeAccountSetupError extends Error {}

/**
 * Unsigned account setup only, not a swap or SOL deposit. The trusted caller
 * must fetch a current confirmed blockhash, recheck account/rent state and
 * simulate before presenting the exact transaction for wallet confirmation.
 * No read, signature or transaction submission happens in this helper.
 */
export function prepareFeeAccountSetup(input: unknown, lifetime: unknown) {
  ensureSolanaBuffer();
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length !== 2 ||
      Object.keys(input).some(key => key !== 'wallet' && key !== 'cluster') ||
      !('wallet' in input) || input.wallet !== SWAP_FEE_AUTHORITY ||
      !('cluster' in input) || input.cluster !== 'mainnet-beta') {
    throw new FeeAccountSetupError('Connect the approved fee-recipient wallet on mainnet to prepare account setup.');
  }
  if (!lifetime || typeof lifetime !== 'object' || Array.isArray(lifetime) ||
      !('blockhash' in lifetime) || typeof lifetime.blockhash !== 'string' ||
      !('lastValidBlockHeight' in lifetime) || typeof lifetime.lastValidBlockHeight !== 'number' ||
      !Number.isSafeInteger(lifetime.lastValidBlockHeight) || lifetime.lastValidBlockHeight <= 0) {
    throw new FeeAccountSetupError('A current blockhash lifetime is required.');
  }
  try {
    if (new PublicKey(lifetime.blockhash).toBase58() !== lifetime.blockhash) throw new Error('Invalid blockhash');
  } catch { throw new FeeAccountSetupError('A current blockhash lifetime is required.'); }
  const owner = new PublicKey(SWAP_FEE_AUTHORITY);
  const accounts = Object.freeze(feeMints.map(({ symbol, mint }) => Object.freeze({
    symbol, mint, tokenAccount: getAssociatedTokenAddressSync(new PublicKey(mint), owner, false, TOKEN_PROGRAM_ID).toBase58(),
  })));
  const instructions = accounts.map(({ mint, tokenAccount }) =>
    createAssociatedTokenAccountIdempotentInstruction(owner, new PublicKey(tokenAccount), owner, new PublicKey(mint), TOKEN_PROGRAM_ID));
  const message = new TransactionMessage({ payerKey: owner, recentBlockhash: lifetime.blockhash, instructions }).compileToV0Message();
  const transaction = new VersionedTransaction(message);
  return Object.freeze({
    cluster: 'mainnet-beta' as const, payer: SWAP_FEE_AUTHORITY, authority: SWAP_FEE_AUTHORITY,
    accounts, unsignedTransaction: Buffer.from(transaction.serialize()).toString('base64'),
    lastValidBlockHeight: lifetime.lastValidBlockHeight,
    requiresSimulation: true as const, requiresWalletConfirmation: true as const, setupOnly: true as const,
  });
}
