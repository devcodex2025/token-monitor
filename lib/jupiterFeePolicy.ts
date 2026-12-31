import { Buffer } from 'buffer';
import { PublicKey, type AccountInfo } from '@solana/web3.js';
import { ACCOUNT_SIZE, AccountLayout, AccountState, TOKEN_PROGRAM_ID, unpackAccount } from '@solana/spl-token';
import { ensureSolanaBuffer } from './solanaBuffer';

/** User-approved swap policy. Subscription pricing and demo fees are separate. */
export const APPROVED_SWAP_FEE_BPS = 50;
export const SWAP_FEE_AUTHORITY = 'kUMEKAPv1rd2TtnxsJrTvtZ6LDdjK7bmKFF8HzwYi95';
export const SWAP_FEE_USDC_MINT = new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v');
export const SWAP_FEE_WSOL_MINT = new PublicKey('So11111111111111111111111111111111111111112');
const maxTokenUnits = 18_446_744_073_709_551_615n;

export class SwapFeePolicyError extends Error {}

function key(address: string) {
  try {
    const parsed = new PublicKey(address);
    if (parsed.toBase58() !== address) throw new Error('Noncanonical address');
    return parsed;
  } catch {
    throw new SwapFeePolicyError('Invalid swap fee configuration.');
  }
}

/** Floor in native token units; reject dust instead of silently waiving our fee. */
export function calculateSwapFeeUnits(grossUnits: bigint): bigint {
  if (typeof grossUnits !== 'bigint' || grossUnits <= 0n || grossUnits > maxTokenUnits) {
    throw new SwapFeePolicyError('Swap amount is outside the supported token range.');
  }
  const fee = grossUnits * BigInt(APPROVED_SWAP_FEE_BPS) / 10000n;
  if (fee === 0n) throw new SwapFeePolicyError('Swap amount is too small to collect the platform fee.');
  return fee;
}

/**
 * Call on the server with operator config and a fresh trusted-RPC account read,
 * never client-supplied account bytes. This pure check performs no network I/O.
 * Legacy SPL fee accounts only for now; Token2022 needs an extension policy.
 * Success is not transaction approval or proof that a fee has been collected.
 */
export function resolveSwapFeePolicy(
  pair: { inputMint: string; outputMint: string },
  configured: { mint: string; address: string } | undefined,
  snapshot: { address: string; info: AccountInfo<Buffer> | null },
) {
  ensureSolanaBuffer();
  key(pair.inputMint);
  key(pair.outputMint);
  if (!configured || pair.inputMint === pair.outputMint ||
      (configured.mint !== pair.inputMint && configured.mint !== pair.outputMint) ||
      configured.address === SWAP_FEE_AUTHORITY || snapshot.address !== configured.address) {
    throw new SwapFeePolicyError('A verified token fee account is required for this swap.');
  }
  const address = key(configured.address);
  const mint = key(configured.mint);
  const authority = key(SWAP_FEE_AUTHORITY);
  try {
    const info = snapshot.info;
    if (!info || info.executable || !Buffer.isBuffer(info.data) || info.data.length !== ACCOUNT_SIZE ||
        !info.owner.equals(TOKEN_PROGRAM_ID)) throw new Error('Unsupported account');
    const account = unpackAccount(address, info, TOKEN_PROGRAM_ID);
    if (AccountLayout.decode(info.data).state !== AccountState.Initialized ||
        !account.mint.equals(mint) || !account.owner.equals(authority) ||
        account.delegate !== null || account.delegatedAmount !== 0n ||
        (account.closeAuthority !== null && !account.closeAuthority.equals(authority))) {
      throw new Error('Mismatched account');
    }
  } catch {
    throw new SwapFeePolicyError('The configured token fee account is unavailable or does not match the approved policy.');
  }
  return {
    platformFeeBps: APPROVED_SWAP_FEE_BPS,
    feeAccount: address.toBase58(),
    feeMint: mint.toBase58(),
    authority: SWAP_FEE_AUTHORITY,
  } as const;
}
