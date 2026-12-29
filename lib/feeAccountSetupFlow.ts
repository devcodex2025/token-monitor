import { Buffer } from 'buffer';
import bs58 from 'bs58';
import { PublicKey, VersionedTransaction, type AccountInfo, type MessageV0 } from '@solana/web3.js';
import { ACCOUNT_SIZE } from '@solana/spl-token';
import { prepareFeeAccountSetup } from './jupiterFeeAccountSetup';
import { resolveSwapFeePolicy, SWAP_FEE_AUTHORITY } from './jupiterFeePolicy';

export const MAINNET_GENESIS = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d';
const preparations = new WeakSet<object>();
const submissions = new WeakSet<object>();
const usdc = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const sol = 'So11111111111111111111111111111111111111112';
export interface SetupRpc {
  getGenesisHash(): Promise<string>;
  getLatestBlockhash(commitment: 'confirmed'): Promise<{ blockhash: string; lastValidBlockHeight: number }>;
  getMinimumBalanceForRentExemption(size: number, commitment: 'confirmed'): Promise<number>;
  getMultipleAccountsInfo(keys: PublicKey[], commitment: 'confirmed'): Promise<Array<AccountInfo<Buffer> | null>>;
  getFeeForMessage(message: MessageV0, commitment: 'confirmed'): Promise<{ value: number | null }>;
  simulateTransaction(tx: VersionedTransaction, config: { sigVerify: boolean; commitment: 'confirmed' }): Promise<{ value: { err: unknown } }>;
  getBlockHeight(commitment: 'confirmed' | 'finalized'): Promise<number>;
  isBlockhashValid(blockhash: string, config: { commitment: 'confirmed' | 'finalized' }): Promise<{ value: boolean }>;
  sendRawTransaction(bytes: Uint8Array, config: { skipPreflight: boolean; maxRetries: number }): Promise<string>;
  confirmTransaction(strategy: { signature: string; blockhash: string; lastValidBlockHeight: number }, commitment: 'confirmed'): Promise<{ value: { err: unknown } }>;
  getSignatureStatuses(signatures: string[], config: { searchTransactionHistory: boolean }): Promise<{ value: Array<{ err: unknown; confirmationStatus?: string | null } | null> }>;
}
export type SetupIdentity = { wallet: () => string | undefined; isCurrent: () => boolean };
export type SetupReceipt = { signature: string; blockhash: string; lastValidBlockHeight: number; payer: string };
export class SetupFlowError extends Error {
  constructor(message: string, readonly pending?: SetupReceipt) { super(message); }
}
function guard(identity: SetupIdentity) {
  if (!identity.isCurrent() || identity.wallet() !== SWAP_FEE_AUTHORITY) throw new SetupFlowError('Wallet or session changed. Prepare again.');
}
async function read<T>(action: () => Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([action(), new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new SetupFlowError('RPC timed out. No automatic retry was started.')), 15000);
    })]);
  } catch (error) {
    if (error instanceof SetupFlowError) throw error;
    throw new SetupFlowError('Solana RPC is unavailable. No automatic retry was started.');
  } finally { if (timer) clearTimeout(timer); }
}
async function mainnet(rpc: SetupRpc, identity: SetupIdentity) {
  guard(identity);
  if (await read(() => rpc.getGenesisHash()) !== MAINNET_GENESIS) throw new SetupFlowError('Select Solana mainnet.');
  guard(identity);
}
function txOf(plan: ReturnType<typeof prepareFeeAccountSetup>) {
  return VersionedTransaction.deserialize(Buffer.from(plan.unsignedTransaction, 'base64'));
}
async function missingAccounts(rpc: SetupRpc, plan: ReturnType<typeof prepareFeeAccountSetup>) {
  const values = await read(() => rpc.getMultipleAccountsInfo(plan.accounts.map(account => new PublicKey(account.tokenAccount)), 'confirmed'));
  if (values.length !== plan.accounts.length) throw new SetupFlowError('Could not verify fee-account state.');
  let missing = 0;
  for (const [index, info] of values.entries()) {
    if (!info) { missing++; continue; }
    const account = plan.accounts[index];
    try { resolveSwapFeePolicy({ inputMint: usdc, outputMint: sol }, { mint: account.mint, address: account.tokenAccount }, { address: account.tokenAccount, info }); }
    catch { throw new SetupFlowError('An existing fee account does not match the approved policy.'); }
  }
  return missing;
}
function lamports(value: unknown): bigint {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new SetupFlowError('Could not verify setup costs.');
  return BigInt(value);
}
export function formatSetupSol(value: string) {
  const units = BigInt(value);
  return `${units / 1000000000n}.${(units % 1000000000n).toString().padStart(9, '0')}`;
}
export async function prepareOperatorSetup(rpc: SetupRpc, identity: SetupIdentity, now = Date.now) {
  await mainnet(rpc, identity);
  const lifetime = await read(() => rpc.getLatestBlockhash('confirmed'));
  guard(identity);
  const plan = prepareFeeAccountSetup({ wallet: identity.wallet(), cluster: 'mainnet-beta' }, lifetime);
  const missing = await missingAccounts(rpc, plan);
  guard(identity);
  let rent = 0n; let fee = 0n;
  if (missing) {
    rent = lamports(await read(() => rpc.getMinimumBalanceForRentExemption(ACCOUNT_SIZE, 'confirmed')));
    const feeResponse = await read(() => rpc.getFeeForMessage(txOf(plan).message as MessageV0, 'confirmed'));
    fee = lamports(feeResponse.value);
    guard(identity);
    const simulation = await read(() => rpc.simulateTransaction(txOf(plan), { sigVerify: false, commitment: 'confirmed' }));
    if (simulation.value.err !== null) throw new SetupFlowError('Setup simulation failed. Check SOL for rent and network fees, then prepare again.');
  }
  guard(identity);
  const prepared = Object.freeze({ plan, missing, rentPerAccount: rent.toString(), networkFee: fee.toString(),
    maximumCost: (rent * BigInt(missing) + fee).toString(), expiresAt: now() + 30000 });
  preparations.add(prepared);
  return prepared;
}
export type PreparedOperatorSetup = Awaited<ReturnType<typeof prepareOperatorSetup>>;

export async function submitOperatorSetup(
  prepared: PreparedOperatorSetup, rpc: SetupRpc, identity: SetupIdentity,
  sign: (tx: VersionedTransaction) => Promise<VersionedTransaction>,
  onPending: (receipt: SetupReceipt) => void, now = Date.now,
) {
  if (!preparations.has(prepared) || submissions.has(prepared)) throw new SetupFlowError('This preparation was already used. Check its receipt or prepare again.');
  submissions.add(prepared);
  const current = async () => {
    guard(identity);
    const validAge = () => { const time = now(); return Number.isSafeInteger(time) && time > 0 && time >= prepared.expiresAt - 30000 && time < prepared.expiresAt; };
    if (!preparations.has(prepared) || !prepared.missing || !validAge()) {
      throw new SetupFlowError('Setup expired. Prepare a fresh transaction.');
    }
    const height = await read(() => rpc.getBlockHeight('confirmed'));
    if (!Number.isSafeInteger(height) || height < 0 || height > prepared.plan.lastValidBlockHeight || !validAge()) {
      throw new SetupFlowError('Setup expired or block height is unavailable. Prepare a fresh transaction.');
    }
    guard(identity);
  };
  await mainnet(rpc, identity); await current();
  const missing = await missingAccounts(rpc, prepared.plan);
  if (!missing) throw new SetupFlowError('Both accounts already exist. Prepare again to verify them without signing.');
  if (missing > prepared.missing ||
      lamports(await read(() => rpc.getMinimumBalanceForRentExemption(ACCOUNT_SIZE, 'confirmed'))) > BigInt(prepared.rentPerAccount) ||
      lamports((await read(() => rpc.getFeeForMessage(txOf(prepared.plan).message as MessageV0, 'confirmed'))).value) > BigInt(prepared.networkFee)) {
    throw new SetupFlowError('Setup costs changed. Prepare again before signing.');
  }
  const unsigned = txOf(prepared.plan);
  const message = unsigned.message.serialize();
  const simulation = await read(() => rpc.simulateTransaction(unsigned, { sigVerify: false, commitment: 'confirmed' }));
  if (simulation.value.err !== null) throw new SetupFlowError('Setup simulation failed. No wallet signature was requested.');
  await current();
  let signed: VersionedTransaction;
  try { signed = await sign(unsigned); }
  catch { throw new SetupFlowError('Wallet confirmation was cancelled or unavailable. Nothing was submitted.'); }
  await current(); await mainnet(rpc, identity); await current();
  if (!Buffer.from(signed.message.serialize()).equals(Buffer.from(message)) || signed.signatures.length !== 1 ||
      signed.signatures[0].every(byte => byte === 0)) throw new SetupFlowError('Wallet returned a changed or unsigned transaction. Nothing was submitted.');
  const receipt = { signature: bs58.encode(signed.signatures[0]), blockhash: unsigned.message.recentBlockhash,
    lastValidBlockHeight: prepared.plan.lastValidBlockHeight, payer: SWAP_FEE_AUTHORITY };
  // Persist before sending: a transport timeout must never lead to a second payment.
  onPending(receipt);
  guard(identity);
  try {
    const signature = await read(() => rpc.sendRawTransaction(signed.serialize(), { skipPreflight: false, maxRetries: 0 }));
    if (signature !== receipt.signature) throw new Error('Signature mismatch');
    const confirmation = await read(() => rpc.confirmTransaction(receipt, 'confirmed'));
    if (confirmation.value.err !== null) throw new SetupFlowError('The setup transaction failed on Solana.', receipt);
    if (await missingAccounts(rpc, prepared.plan)) throw new Error('Accounts not observed yet');
    return receipt;
  } catch (error) {
    if (error instanceof SetupFlowError && error.pending) throw error;
    throw new SetupFlowError('Confirmation is not yet known. Check this signature before any new setup.', receipt);
  }
}

export async function checkOperatorSetup(rpc: SetupRpc, identity: SetupIdentity, receipt: SetupReceipt) {
  await mainnet(rpc, identity);
  let plan: ReturnType<typeof prepareFeeAccountSetup>;
  try {
    if (receipt.payer !== SWAP_FEE_AUTHORITY || typeof receipt.signature !== 'string' ||
        receipt.signature.length > 88 || bs58.decode(receipt.signature).length !== 64) throw new Error('Invalid receipt');
    plan = prepareFeeAccountSetup({ wallet: identity.wallet(), cluster: 'mainnet-beta' }, receipt);
  } catch { throw new SetupFlowError('Stored setup receipt is invalid.'); }
  async function readStatus() {
    const response = await read(() => rpc.getSignatureStatuses([receipt.signature], { searchTransactionHistory: true }));
    guard(identity);
    if (!Array.isArray(response.value) || response.value.length !== 1) throw new SetupFlowError('Could not verify transaction status.');
    const status = response.value[0];
    if (status !== null && (!status || typeof status !== 'object' || !('err' in status) ||
        ![undefined, null, 'processed', 'confirmed', 'finalized'].includes(status.confirmationStatus))) {
      throw new SetupFlowError('Could not verify transaction status.');
    }
    return status;
  }
  async function observed(status: NonNullable<Awaited<ReturnType<typeof readStatus>>>) {
    if (!['confirmed', 'finalized'].includes(status.confirmationStatus ?? '')) return 'pending' as const;
    if (status.err !== null) return 'failed' as const;
    const missing = await missingAccounts(rpc, plan);
    guard(identity);
    return missing ? 'pending' as const : 'confirmed' as const;
  }
  const status = await readStatus();
  if (status !== null) return observed(status);
  // A confirmed tip may roll back. Only a finalized height past the signed
  // lifetime permits recovery of a transaction absent from signature history.
  const height = await read(() => rpc.getBlockHeight('finalized'));
  guard(identity);
  if (!Number.isSafeInteger(height) || height < 0) throw new SetupFlowError('Could not verify transaction expiry.');
  if (height <= plan.lastValidBlockHeight) return 'pending' as const;
  const validity = await read(() => rpc.isBlockhashValid(receipt.blockhash, { commitment: 'finalized' }));
  guard(identity);
  if (typeof validity.value !== 'boolean') throw new SetupFlowError('Could not verify transaction expiry.');
  if (validity.value) return 'pending' as const;
  // A fresh confirmed hash might not yet exist in the finalized bank. Checking
  // both also avoids premature recovery from a corrupted stored height alone.
  const confirmedValidity = await read(() => rpc.isBlockhashValid(receipt.blockhash, { commitment: 'confirmed' }));
  guard(identity);
  if (typeof confirmedValidity.value !== 'boolean') throw new SetupFlowError('Could not verify transaction expiry.');
  if (confirmedValidity.value) return 'pending' as const;
  const finalStatus = await readStatus();
  if (finalStatus !== null) return observed(finalStatus);
  const missing = await missingAccounts(rpc, plan);
  guard(identity);
  // Existing accounts prove current state, not confirmation of this signature.
  return missing ? 'expired' as const : 'accounts_ready' as const;
}
