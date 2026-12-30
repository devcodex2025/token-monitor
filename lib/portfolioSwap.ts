import { Buffer } from 'buffer';
import {
  AddressLookupTableAccount, ComputeBudgetProgram, Connection, PublicKey, TransactionInstruction,
  TransactionMessage, VersionedTransaction, type AccountInfo,
} from '@solana/web3.js';
import {
  ACCOUNT_SIZE, AccountLayout, AccountState, createAssociatedTokenAccountIdempotentInstruction, getAssociatedTokenAddressSync,
  TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID, getScaledUiAmountConfig, unpackAccount, unpackMint,
} from '@solana/spl-token';
import { FULL_WEIGHT, inspectWeightedImport, parseImportBudget } from './portfolioImportFormat';
import { parseQuantityUnits } from './portfolioAccounting';
import { prepareJupiterBuildRequest } from './jupiterBuildRequest';
import { fetchJupiterBuildCandidate, JupiterBuildQuoteError } from './jupiterBuildQuote';
import { APPROVED_SWAP_FEE_BPS, calculateSwapFeeUnits, SWAP_FEE_AUTHORITY, SWAP_FEE_USDC_MINT } from './jupiterFeePolicy';
import { ensureSolanaBuffer } from './solanaBuffer';

export const USDC_MINT = SWAP_FEE_USDC_MINT;
const feeOwner = new PublicKey(SWAP_FEE_AUTHORITY);
export const feeAddress = getAssociatedTokenAddressSync(USDC_MINT, feeOwner);
const mainnetGenesis = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d';
const slippage = 50;
export const portfolioSwapProgram = new PublicKey('JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4');
const jupiter = portfolioSwapProgram;
const eventAuthority = PublicKey.findProgramAddressSync([Buffer.from('__event_authority')], jupiter)[0];
type Candidate = Awaited<ReturnType<typeof fetchJupiterBuildCandidate>>;
type Leg = { mint: PublicKey; amount: bigint; fee: bigint };

export class PortfolioReviewError extends Error {
  constructor(message: string, readonly mint?: string) { super(message); }
}

function requireCheck(pass: unknown, message = 'Cannot verify every swap. No order was sent.'): asserts pass {
  if (!pass) throw new PortfolioReviewError(message);
}

export function portfolioRows(value: unknown) {
  const result = inspectWeightedImport(value);
  requireCheck(!result.issues.length && result.totalWeight === FULL_WEIGHT, 'Use unique mints and positive weights totaling 100%.');
  return result.rows.map(({mint, weight}) => {
    requireCheck(new PublicKey(mint).toBase58() === mint, 'Invalid Solana mint.');
    return {mint, weight};
  });
}

export function allocatePortfolio(value: unknown, budget: string) {
  const rows = portfolioRows(value);
  const cents = parseImportBudget(budget);
  requireCheck(cents, 'Enter a positive USDC budget with up to two decimal places.');
  const total = cents * 10000n;
  let left = total;
  const legs = rows.map(({mint,weight}, i) => {
    requireCheck(mint !== USDC_MINT.toBase58(), 'USDC is the payment asset. Remove it from the buy list.');
    const amount = i === rows.length - 1 ? left : total * parseQuantityUnits(weight)! / FULL_WEIGHT;
    left -= amount;
    return {mint:new PublicKey(mint), amount, fee:calculateSwapFeeUnits(amount)};
  });
  return {total, legs, fee:legs.reduce((sum,leg) => sum + leg.fee, 0n)};
}

// Only Jupiter ExactIn RouteV2 / SharedAccountsRouteV2, USDC input and SPL or Token-2022 output.
// Never forward setup, cleanup, tips, compute limits or arbitrary transfers from the provider.
export function reviewSwap(candidate: Candidate, payer: PublicKey, leg: Leg, outputProgram = TOKEN_PROGRAM_ID) {
  const { quote, instructions } = candidate;
  const swap = instructions.swapInstruction;
  const data = Buffer.from(swap.data, 'base64');
  const discriminator = data.subarray(0,8).toString('hex');
  const shared = discriminator === 'd19853937cfed8e9';
  const offset = shared ? 9 : 8;
  requireCheck(!instructions.cleanupInstruction && swap.programId === jupiter.toBase58() &&
    (shared || discriminator === 'bb64facc31c4af14') && data.length > offset + 26 &&
    data.readBigUInt64LE(offset) === leg.amount && data.readBigUInt64LE(offset+8) === BigInt(quote.outAmount) &&
    data.readUInt16LE(offset+16) === slippage && data.readUInt16LE(offset+18) === APPROVED_SWAP_FEE_BPS &&
    data.readUInt16LE(offset+20) === 0 && data.readUInt32LE(offset+22) > 0);
  const source = getAssociatedTokenAddressSync(USDC_MINT,payer);
  requireCheck(outputProgram.equals(TOKEN_PROGRAM_ID) || outputProgram.equals(TOKEN_2022_PROGRAM_ID));
  const dest = getAssociatedTokenAddressSync(leg.mint,payer,false,outputProgram);
  const keys = swap.accounts.map(a=>({...a,pubkey:new PublicKey(a.pubkey)}));
  const expected = shared
    ? [null,payer,source,null,null,dest,USDC_MINT,leg.mint,TOKEN_PROGRAM_ID,outputProgram,eventAuthority,jupiter,feeAddress]
    : [payer,source,dest,USDC_MINT,leg.mint,TOKEN_PROGRAM_ID,outputProgram,jupiter,eventAuthority,jupiter,feeAddress];
  requireCheck(expected.every((key,i)=>!key || key.equals(keys[i]?.pubkey ?? PublicKey.default)) &&
    keys[expected.length-1].isWritable && keys.filter(k=>k.isSigner).length===1 &&
    keys[shared ? 1 : 0].isSigner &&
    // DEX remaining accounts may repeat the taker as a read-only account.
    // Do not allow native transfers or additional writable taker aliases.
    !keys.some(k=>k.pubkey.equals(PublicKey.default)) &&
    keys.every((k,i)=>!k.pubkey.equals(payer) || (!k.isWritable && (i===(shared ? 1 : 0) || i>=expected.length))) &&
    keys.filter(k=>k.pubkey.equals(feeAddress)).length===1);
  return new TransactionInstruction({programId:jupiter,keys,data});
}

function verifiedBalance(address: PublicKey, info: AccountInfo<Buffer> | null, mint: PublicKey, owner: PublicKey, program = TOKEN_PROGRAM_ID) {
  if (!info) return 0n;
  const account = unpackAccount(address,info,program);
  requireCheck(account.owner.equals(owner) && account.mint.equals(mint) && account.isInitialized &&
    !account.isFrozen && !account.delegate && !account.closeAuthority);
  return account.amount;
}

function verifiedFeeBalance(account: AccountInfo<Buffer> | null) {
  if (!account) return 0n;
  requireCheck(!account.executable && account.data.length === ACCOUNT_SIZE);
  const data = AccountLayout.decode(account.data);
  requireCheck(data.state === AccountState.Initialized && data.delegatedAmount === 0n);
  return verifiedBalance(feeAddress, account, USDC_MINT, feeOwner);
}

export async function checkPortfolioAvailability(connection: Pick<Connection, 'getAccountInfo' | 'getGenesisHash'>) {
  let account: AccountInfo<Buffer> | null;
  try {
    if (await connection.getGenesisHash() !== mainnetGenesis) return 'wrong-network';
    account = await connection.getAccountInfo(feeAddress, 'confirmed');
  } catch {
    return 'rpc-unavailable';
  }
  if (!account) return 'fee-account-missing';
  try {
    ensureSolanaBuffer();
    verifiedFeeBalance(account);
    return 'ready';
  } catch {
    return 'fee-account-invalid';
  }
}

export async function confirmPortfolioPurchase(connection: Pick<Connection, 'getSignatureStatus' | 'getBlockHeight'>,
  signature: string, lastValidBlockHeight: number) {
  const deadline = Date.now() + 90_000;
  do {
    const {value} = await connection.getSignatureStatus(signature);
    if (value?.confirmationStatus === 'confirmed' || value?.confirmationStatus === 'finalized') return value;
    if (await connection.getBlockHeight('confirmed') > lastValidBlockHeight) break;
    await new Promise(resolve => setTimeout(resolve, 2500));
  } while (Date.now() < deadline);
  throw new Error('Checkout confirmation unavailable.');
}

export function portfolioBatch(plan: ReturnType<typeof allocatePortfolio>, start: number, size: number) {
  requireCheck(Number.isInteger(start) && start>=0 && start<plan.legs.length &&
    Number.isInteger(size) && size>=1 && size<=5, 'Use a valid transaction group.');
  const legs = plan.legs.slice(start,start+size);
  return {legs, total:legs.reduce((sum,l)=>sum+l.amount,0n),fee:legs.reduce((sum,l)=>sum+l.fee,0n)};
}

export async function preparePortfolio(connection: Connection, payer: PublicKey, value: unknown, budget: string,
  group?: {start:number; size:number}) {
  ensureSolanaBuffer();
  const full = allocatePortfolio(value,budget);
  const plan = group ? portfolioBatch(full,group.start,group.size) : full;
  requireCheck(plan.legs.length <= 5, 'Use separate transactions for this portfolio.');
  requireCheck(!payer.equals(feeOwner) && PublicKey.isOnCurve(payer.toBytes()), 'Connect a buyer wallet.');
  const source = getAssociatedTokenAddressSync(USDC_MINT,payer);
  const mintInfos = await connection.getMultipleAccountsInfo(plan.legs.map(l=>l.mint),'confirmed');
  const programs = mintInfos.map(info=>{
    requireCheck(info && (info.owner.equals(TOKEN_PROGRAM_ID) || info.owner.equals(TOKEN_2022_PROGRAM_ID)),
      'Portfolio contains an unsupported token program.');
    return info.owner;
  });
  const outputs = plan.legs.map((l,i)=>getAssociatedTokenAddressSync(l.mint,payer,false,programs[i]));
  const accounts = [source,feeAddress,...outputs];
  const [genesis, initial] = await Promise.all([connection.getGenesisHash(),
    connection.getMultipleAccountsInfoAndContext([...accounts,...plan.legs.map(l=>l.mint)],'confirmed')]);
  requireCheck(genesis === mainnetGenesis, 'Switch to Solana mainnet.');
  const infos = initial.value;
  const feeAccountCreation = infos[1] === null
    ? createAssociatedTokenAccountIdempotentInstruction(payer,feeAddress,feeOwner,USDC_MINT) : undefined;
  const balanceOf = (i: number, info: AccountInfo<Buffer> | null) => i===1 ? verifiedFeeBalance(info)
    : verifiedBalance(accounts[i],info,i===0 ? USDC_MINT : plan.legs[i-2].mint,payer,i===0 ? TOKEN_PROGRAM_ID : programs[i-2]);
  const before = accounts.map((_,i)=>balanceOf(i,infos[i]));
  requireCheck(before[0]>=plan.total, 'Insufficient USDC in the connected wallet.');
  const mints = plan.legs.map((leg,i)=>unpackMint(leg.mint,infos[accounts.length+i],programs[i]));
  const started = Date.now();
  const swaps: {candidate: Candidate; instruction: TransactionInstruction}[] = [];
  let nextQuoteAt = started;
  for (const [i,leg] of plan.legs.entries()) {
    const prepared = prepareJupiterBuildRequest({
      inputMint:USDC_MINT.toBase58(), outputMint:leg.mint.toBase58(), taker:payer.toBase58(),
      amount:String(leg.amount), slippageBps:slippage,
    },{mint:USDC_MINT.toBase58(),address:feeAddress.toBase58()},{
      address:feeAddress.toBase58(), info:infos[1], observedAt:started, cluster:'mainnet-beta', contextSlot:initial.context.slot,
    },started,feeAccountCreation);
    for (const maxAccounts of [24,32]) {
      const delay = nextQuoteAt - Date.now();
      if (delay > 0) await new Promise(resolve=>setTimeout(resolve,delay));
      nextQuoteAt = Date.now() + 1050;
      try {
        const candidate = await fetchJupiterBuildCandidate(prepared,{
          fetcher:(url,options)=>fetch(String(url)+'&maxAccounts='+maxAccounts,options),
        });
        swaps.push({candidate,instruction:reviewSwap(candidate,payer,leg,programs[i])});
        break;
      } catch (error) {
        if (error instanceof PortfolioReviewError || (error instanceof JupiterBuildQuoteError && error.kind==='no_route')) {
          if (maxAccounts===24) continue;
          throw new PortfolioReviewError('Jupiter has no route we can verify for this amount. Try a different budget or review the asset later. No order was sent.',leg.mint.toBase58());
        }
        throw error;
      }
    }
  }
  const instructions = [ComputeBudgetProgram.setComputeUnitLimit({units:1400000}),
    ComputeBudgetProgram.setComputeUnitPrice({microLamports:1000})];
  if (feeAccountCreation) instructions.push(feeAccountCreation);
  for (const [i,leg] of plan.legs.entries()) {
    if (!infos[i+2]) instructions.push(createAssociatedTokenAccountIdempotentInstruction(payer,outputs[i],payer,leg.mint,programs[i]));
    instructions.push(swaps[i].instruction);
  }
  const tableKeys = [...new Set(swaps.flatMap(({candidate})=>Object.keys(candidate.instructions.addressesByLookupTableAddress)))].map(s=>new PublicKey(s));
  const tableData = tableKeys.length ? await connection.getMultipleAccountsInfo(tableKeys,'confirmed') : [];
  const tables = tableKeys.map((key,i)=>{
    const info = tableData[i];
    requireCheck(info?.owner.toBase58()==='AddressLookupTab1e1111111111111111111111111');
    const table = new AddressLookupTableAccount({key,state:AddressLookupTableAccount.deserialize(info.data)});
    requireCheck(table.isActive());
    return table;
  });
  const lifetime = await connection.getLatestBlockhash('confirmed');
  const message = new TransactionMessage({payerKey:payer,recentBlockhash:lifetime.blockhash,instructions}).compileToV0Message(tables);
  const transaction = new VersionedTransaction(message);
  const keys = message.getAccountKeys({addressLookupTableAccounts:tables});
  const tooLarge = 'Portfolio exceeds one transaction. Choose a smaller group. No order was sent.';
  requireCheck(keys.length<=64,tooLarge);
  requireCheck(message.header.numRequiredSignatures===1);
  let transactionSize: number;
  try { transactionSize = transaction.serialize().length; }
  catch (error) {
    if (error instanceof RangeError) throw new PortfolioReviewError(tooLarge);
    throw error;
  }
  requireCheck(transactionSize<=1232,tooLarge);
  // Reject routes exposing unrelated user token accounts, even if passed as remaining accounts.
  const writable = Array.from({length:keys.length},(_,i)=>i).filter(i=>message.isAccountWritable(i))
    .map(i=>keys.get(i)!).filter(k=>!k.equals(payer) && !accounts.some(a=>a.equals(k)));
  if(writable.length) {
    const extra = await connection.getMultipleAccountsInfo(writable,'confirmed');
    for (const info of extra) requireCheck(!info || !info.data.subarray(32,64).equals(payer.toBuffer()));
  }
  const newAccountIndexes = accounts.flatMap((_,i)=>i>0 && infos[i]===null ? [i] : []);
  const [balance,network] = await Promise.all([connection.getBalance(payer,'confirmed'),
    connection.getFeeForMessage(message,'confirmed')]);
  requireCheck(network.value !== null && network.value <= 100000, 'Network fee unavailable or too high.');
  requireCheck(balance >= network.value, 'Insufficient SOL for network fees.');
  const simulation = await connection.simulateTransaction(transaction,{
    sigVerify:false, commitment:'confirmed', minContextSlot:initial.context.slot,
    accounts:{encoding:'base64',addresses:[payer,...accounts].map(a=>a.toBase58())},
  });
  const after = simulation.value.accounts;
  requireCheck(!simulation.value.err && after && after.length===accounts.length+1,
    'Portfolio simulation failed. Check SOL for fees and token accounts. No order was sent.');
  // Token-2022 extensions affect account size. Price rent for the actual simulated ATA.
  const createdAccounts = newAccountIndexes.map(i=>{
    const account = after[i+1];
    const data = account?.data;
    requireCheck(data && data[1]==='base64');
    const size = Buffer.from(data[0],'base64').length;
    requireCheck(size>=ACCOUNT_SIZE && size<=1024 && (i!==1 || size===ACCOUNT_SIZE));
    return {i,size,lamports:account.lamports};
  });
  const sizes = new Set(createdAccounts.map(account=>account.size));
  const rent = new Map(await Promise.all([...sizes].map(async size =>
    [size,await connection.getMinimumBalanceForRentExemption(size,'confirmed')] as const)));
  let solCost = network.value;
  for (const account of createdAccounts) {
    requireCheck(account.lamports===rent.get(account.size));
    solCost += account.lamports;
  }
  requireCheck(balance>=solCost && after[0]?.lamports===balance-solCost,'Network debit did not match fees and account rent.');
  const deltas = after.slice(1).map((a,i)=>{
    requireCheck(a && a.data[1]==='base64');
    return balanceOf(i,{...a,owner:new PublicKey(a.owner),data:Buffer.from(a.data[0],'base64')}) - before[i];
  });
  requireCheck(deltas[0]===-plan.total && deltas[1]===plan.fee &&
    swaps.every(({candidate},i)=>deltas[i+2]>=BigInt(candidate.quote.minimumOutAmount)), 'Swap amounts or commission did not match the preview.');
  const expires = started + 15000;
  requireCheck(Date.now()<expires,'Quote expired. Refresh to review new prices.');
  return {transaction, lifetime, expires, wallet:payer.toBase58(), total:plan.total, fee:plan.fee,
    newAccounts:createdAccounts.length,solCost,feeAccountRent:createdAccounts.find(account=>account.i===1)?.lamports ?? 0,
    rows:swaps.map(({candidate},i)=>({mint:candidate.quote.outputMint,minimum:candidate.quote.minimumOutAmount,
      decimals:mints[i].decimals,scaled:!!getScaledUiAmountConfig(mints[i])}))};
}
