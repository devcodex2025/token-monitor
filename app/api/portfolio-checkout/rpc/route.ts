import { PublicKey, SystemProgram, VersionedTransaction } from '@solana/web3.js';
import { getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID } from '@solana/spl-token';
import { feeAddress, portfolioSwapProgram, wsolFeeAddress, WSOL_MINT } from '@/lib/portfolioSwap';
import { readBoundedJson, readRequestJson, RequestJsonError } from '@/lib/requestJson';

export const runtime = 'nodejs';

const confirmed = { commitment: 'confirmed' };
const accountConfig = { ...confirmed, encoding: 'base64' };
const headers = { 'Cache-Control': 'no-store' };
const base58 = /^[1-9A-HJ-NP-Za-km-z]+$/;
const base64 = /^[A-Za-z0-9+/]+={0,2}$/;
const noArguments = new Set(['getGenesisHash', 'getLatestBlockhash', 'getBlockHeight']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function address(value: unknown): value is string {
  if (typeof value !== 'string' || value.length < 32 || value.length > 44 || !base58.test(value)) return false;
  try { return new PublicKey(value).toBase58() === value; }
  catch { return false; }
}

function addresses(value: unknown, limit: number): value is string[] {
  return Array.isArray(value) && value.length > 0 && value.length <= limit && value.every(address);
}

function encodedMessage(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 1644 && base64.test(value);
}

const allowedFeeAccounts = new Set([feeAddress.toBase58(), wsolFeeAddress.toBase58()]);
const computeBudgetId = 'ComputeBudget111111111111111111111111111111';
const ataProgramId = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';
const systemProgramId = SystemProgram.programId.toBase58();
const tokenProgramId = TOKEN_PROGRAM_ID.toBase58();

function checkoutTransaction(value: unknown, signed: boolean): value is string {
  if (!encodedMessage(value)) return false;
  try {
    const bytes = Buffer.from(value, 'base64');
    if (bytes.length > 1232 || bytes.toString('base64') !== value) return false;
    const tx = VersionedTransaction.deserialize(bytes);
    const { message } = tx;
    if (tx.version !== 0 || tx.signatures.length !== 1 ||
        tx.signatures[0].some(Boolean) !== signed) return false;
    const payer = message.staticAccountKeys[0];
    if (!payer) return false;
    const payerWsolAta = getAssociatedTokenAddressSync(WSOL_MINT, payer);
    const staticKey = (index: number | undefined) =>
      index !== undefined && index >= 0 && index < message.staticAccountKeys.length
        ? message.staticAccountKeys[index]
        : undefined;
    let hasSwap = false;
    for (const ix of message.compiledInstructions) {
      const program = staticKey(ix.programIdIndex)?.toBase58();
      if (!program) return false;
      if (program === portfolioSwapProgram.toBase58()) {
        hasSwap = true;
      } else if (program === computeBudgetId || program === ataProgramId) {
        continue;
      } else if (program === systemProgramId) {
        // Only allow SystemProgram.transfer from payer into payer's own WSOL ATA for SOL swaps.
        const data = Buffer.from(ix.data);
        if (data.length !== 12 || data.readUInt32LE(0) !== 2 || ix.accountKeyIndexes.length !== 2 ||
            !staticKey(ix.accountKeyIndexes[0])?.equals(payer) ||
            !staticKey(ix.accountKeyIndexes[1])?.equals(payerWsolAta)) return false;
      } else if (program === tokenProgramId) {
        // Only allow SyncNative or CloseAccount on payer's own WSOL ATA returning rent to payer.
        const data = Buffer.from(ix.data);
        const isSyncNative = data.length === 1 && data[0] === 0x11 && ix.accountKeyIndexes.length === 1 &&
          staticKey(ix.accountKeyIndexes[0])?.equals(payerWsolAta);
        const isCloseWsol = data.length === 1 && data[0] === 0x09 && ix.accountKeyIndexes.length === 3 &&
          staticKey(ix.accountKeyIndexes[0])?.equals(payerWsolAta) &&
          staticKey(ix.accountKeyIndexes[1])?.equals(payer) &&
          staticKey(ix.accountKeyIndexes[2])?.equals(payer);
        if (!isSyncNative && !isCloseWsol) return false;
      } else {
        return false;
      }
    }
    return hasSwap;
  } catch { return false; }
}

function checkoutParams(method: string, args: unknown[]) {
  const [input, options] = args;
  if (noArguments.has(method)) return method === 'getGenesisHash' ? [] : [confirmed];
  switch (method) {
    case 'getAccountInfo':
      return typeof input === 'string' && allowedFeeAccounts.has(input) ? [input, accountConfig] : null;
    case 'getMultipleAccounts':
      return addresses(input, 64) ? [input, accountConfig] : null;
    case 'getBalance':
      return address(input) ? [input, confirmed] : null;
    case 'getFeeForMessage':
      return encodedMessage(input) ? [input, confirmed] : null;
    case 'getMinimumBalanceForRentExemption':
      return typeof input === 'number' && Number.isInteger(input) && input >= 165 && input <= 1024 ? [input, confirmed] : null;
    case 'simulateTransaction':
      if (!checkoutTransaction(input, false) || !isRecord(options) || !isRecord(options.accounts) ||
          !addresses(options.accounts.addresses, 8) ||
          !options.accounts.addresses.some(entry => allowedFeeAccounts.has(entry)) ||
          typeof options.minContextSlot !== 'number' || !Number.isSafeInteger(options.minContextSlot) || options.minContextSlot < 0) return null;
      return [input, { ...accountConfig, sigVerify: false, minContextSlot: options.minContextSlot,
        accounts: { addresses: options.accounts.addresses, encoding: 'base64' } }];
    case 'sendTransaction':
      return checkoutTransaction(input, true) ? [input, { encoding: 'base64', skipPreflight: false,
        preflightCommitment: 'confirmed', maxRetries: 2 }] : null;
    case 'getSignatureStatuses':
      return Array.isArray(input) && input.length === 1 && typeof input[0] === 'string' &&
        input[0].length >= 64 && input[0].length <= 88 && base58.test(input[0]) ? [input] : null;
    default:
      return null;
  }
}

export async function POST(request: Request) {
  let body: unknown;
  try { body = await readRequestJson(request, 4096); }
  catch (error) {
    return Response.json({ error: 'Invalid checkout RPC request.' }, { headers, status: error instanceof RequestJsonError ? error.status : 400 });
  }
  if (!isRecord(body) || body.jsonrpc !== '2.0' || typeof body.id !== 'string' || body.id.length > 64 ||
      typeof body.method !== 'string' || !Array.isArray(body.params) || body.params.length > 2) {
    return Response.json({ error: 'Invalid checkout RPC request.' }, { headers, status: 400 });
  }
  const params = checkoutParams(body.method, body.params);
  if (!params) return Response.json({ error: 'Invalid checkout RPC method or parameters.' }, { headers, status: 400 });

  const apiKey = process.env.HELIUS_API_KEY?.trim();
  if (!apiKey) return Response.json({ error: 'Checkout RPC unavailable.' }, { headers, status: 503 });
  const endpoint = new URL('https://mainnet.helius-rpc.com/');
  endpoint.searchParams.set('api-key', apiKey);
  try {
    const response = await fetch(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store', redirect: 'error',
      signal: AbortSignal.timeout(8000), body: JSON.stringify({ jsonrpc: '2.0', id: body.id, method: body.method, params }),
    });
    if (response.ok) {
      const result = await readBoundedJson(response, 2 * 1024 * 1024);
      if (isRecord(result) && result.id === body.id) {
        if ('result' in result) return Response.json({ jsonrpc: '2.0', id: body.id, result: result.result }, { headers });
        if (isRecord(result.error) && typeof result.error.code === 'number') {
          return Response.json({ jsonrpc: '2.0', id: body.id,
            error: { code: result.error.code, message: 'Checkout RPC rejected the request.' } }, { headers });
        }
      }
    } else void response.body?.cancel().catch(() => {});
  } catch { /* Provider URLs and error bodies may contain credentials. */ }
  return Response.json({ error: 'Checkout RPC unavailable.' }, { headers, status: 503 });
}
