import { Buffer } from 'buffer';
import { PublicKey } from '@solana/web3.js';

const jupiterProgram = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4';
const computeProgram = 'ComputeBudget111111111111111111111111111111';
export class JupiterInstructionEnvelopeError extends Error {
  constructor() { super('Swap instructions could not be safely inspected.'); }
}
function fail(): never { throw new JupiterInstructionEnvelopeError(); }
function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : fail();
}
function address(value: unknown) {
  if (typeof value !== 'string' || value.length < 32 || value.length > 44) fail();
  try { if (new PublicKey(value).toBase58() !== value) fail(); }
  catch { fail(); }
  return value;
}

/** Structural validation only. Never authorizes a program instruction or signature. */
export function inspectJupiterInstructionEnvelope(value: unknown, taker: string) {
  address(taker);
  const body = record(value);
  if (body.transactionVersion !== 0 || body.tipInstruction != null ||
      !Array.isArray(body.otherInstructions) || body.otherInstructions.length !== 0) fail();
  let dataBytes = 0; let accountEntries = 0;
  function instruction(value: unknown) {
    const ix = record(value);
    const programId = address(ix.programId);
    if (!Array.isArray(ix.accounts) || ix.accounts.length > 256 || typeof ix.data !== 'string' ||
        ix.data.length > 1644 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(ix.data)) fail();
    const bytes = Buffer.from(ix.data, 'base64');
    if (!bytes.length || bytes.toString('base64') !== ix.data || (dataBytes += bytes.length) > 1232) fail();
    const accounts = Object.freeze(ix.accounts.map(value => {
      const acc = record(value);
      const pubkey = address(acc.pubkey);
      if (typeof acc.isSigner !== 'boolean' || typeof acc.isWritable !== 'boolean' ||
          (acc.isSigner && pubkey !== taker) || ++accountEntries > 1024) fail();
      return Object.freeze({ pubkey, isSigner: acc.isSigner, isWritable: acc.isWritable });
    }));
    return Object.freeze({ programId, accounts, data: ix.data });
  }
  function collection(value: unknown) {
    if (!Array.isArray(value) || value.length > 32) fail();
    return Object.freeze(value.map(instruction));
  }
  const computeBudgetInstructions = collection(body.computeBudgetInstructions);
  if (computeBudgetInstructions.some(ix => ix.programId !== computeProgram || ix.accounts.length)) fail();
  const setupInstructions = collection(body.setupInstructions);
  const swapInstruction = instruction(body.swapInstruction);
  if (swapInstruction.programId !== jupiterProgram || Buffer.from(swapInstruction.data, 'base64').length < 8 ||
      !swapInstruction.accounts.some(acc => acc.isSigner && acc.pubkey === taker)) fail();
  const cleanupInstruction = body.cleanupInstruction == null ? null : instruction(body.cleanupInstruction);

  // Provider lookup contents are hints only. A later gate must read actual ALT state via trusted RPC.
  const lookup = body.addressesByLookupTableAddress == null ? {} : record(body.addressesByLookupTableAddress);
  const entries = Object.entries(lookup);
  if (entries.length > 8) fail();
  // SOL → tokenized stock routes can return three full tables of hints.
  // Compilation still reloads tables from RPC and limits the actual keys to 64.
  let lookupAddresses = 0;
  const addressesByLookupTableAddress = Object.freeze(Object.fromEntries(entries.map(([table, values]) => {
    address(table);
    if (!Array.isArray(values) || values.length > 256 || (lookupAddresses += values.length) > 3 * 256) fail();
    return [table, Object.freeze(values.map(address))];
  })));
  const meta = record(body.blockhashWithMetadata);
  if (!Array.isArray(meta.blockhash) || meta.blockhash.length !== 32 ||
      meta.blockhash.some(byte => !Number.isInteger(byte) || byte < 0 || byte > 255) ||
      typeof meta.lastValidBlockHeight !== 'number' || !Number.isSafeInteger(meta.lastValidBlockHeight) || meta.lastValidBlockHeight <= 0) fail();
  const blockhashWithMetadata = Object.freeze({ blockhash: Object.freeze([...meta.blockhash] as number[]), lastValidBlockHeight: meta.lastValidBlockHeight });
  return Object.freeze({ computeBudgetInstructions, setupInstructions, swapInstruction, cleanupInstruction,
    otherInstructions: Object.freeze([]), tipInstruction: null, addressesByLookupTableAddress, blockhashWithMetadata });
}
