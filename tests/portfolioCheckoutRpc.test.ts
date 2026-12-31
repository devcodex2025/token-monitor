import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Connection, Keypair, PublicKey, SystemProgram, TransactionInstruction, TransactionMessage, VersionedTransaction } from '@solana/web3.js';
import { createCloseAccountInstruction, createSyncNativeInstruction, getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID } from '@solana/spl-token';
import { POST } from '../app/api/portfolio-checkout/rpc/route';
import { checkPortfolioAvailability, confirmPortfolioPurchase, feeAddress, portfolioSwapProgram, wsolFeeAddress, WSOL_MINT } from '../lib/portfolioSwap';

const endpoint = 'http://localhost/api/portfolio-checkout/rpc';
const blockhash = PublicKey.default.toBase58();
const context = {slot:123};
const config = {commitment:'confirmed' as const};

test('checkout SDK calls use the server Helius key and preserve simulation, preflight and confirmation',async()=>{
  const oldKey = process.env.HELIUS_API_KEY;
  const originalFetch = global.fetch;
  const calls: string[] = [];
  process.env.HELIUS_API_KEY = 'fixture-rpc-key';
  const payer=Keypair.generate();
  const message=new TransactionMessage({payerKey:payer.publicKey,recentBlockhash:blockhash,instructions:[
    new TransactionInstruction({programId:portfolioSwapProgram,keys:[{pubkey:feeAddress,isSigner:false,isWritable:true}],data:Buffer.alloc(0)}),
  ]}).compileToV0Message();
  const transaction=new VersionedTransaction(message);
  const signature='1'.repeat(64);
  try {
    global.fetch=async(url,init)=>{
      const target=new URL(String(url));
      assert.equal(target.origin,'https://mainnet.helius-rpc.com');
      assert.equal(target.searchParams.get('api-key'),'fixture-rpc-key');
      assert.equal(init?.redirect,'error');
      const {method,params,id}=JSON.parse(String(init?.body));
      calls.push(method);
      const reply=(result: unknown)=>Response.json({jsonrpc:'2.0',id,result});
      switch(method){
        case 'getGenesisHash': return reply('5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d');
        case 'getAccountInfo':
          assert.deepEqual(params,[String(feeAddress),{...config,encoding:'base64'}]);
          return reply({context,value:null});
        case 'getMultipleAccounts': return reply({context,value:[null]});
        case 'getLatestBlockhash': return reply({context,value:{blockhash,lastValidBlockHeight:100}});
        case 'simulateTransaction':
          assert.deepEqual(params[1],{...config,encoding:'base64',sigVerify:false,minContextSlot:123,
            accounts:{addresses:[String(feeAddress)],encoding:'base64'}});
          return reply({context,value:{err:null,logs:[]}});
        case 'sendTransaction':
          assert.deepEqual(params[1],{encoding:'base64',skipPreflight:false,preflightCommitment:'confirmed',maxRetries:2});
          assert(Buffer.from(params[0],'base64').equals(Buffer.from(transaction.serialize())));
          return reply(signature);
        case 'getSignatureStatuses':
          assert.deepEqual(params,[[signature]]);
          return reply({context,value:[{slot:123,confirmations:1,confirmationStatus:'confirmed',err:null}]});
        default: assert.fail(`Unexpected Helius call ${method}`);
      }
    };
    const connection=new Connection(endpoint,{...config,fetch:(url,init)=>POST(new Request(url,init))});
    assert.equal(await checkPortfolioAvailability(connection),'fee-account-missing');
    assert.deepEqual(await connection.getMultipleAccountsInfo([feeAddress]),[null]);
    assert.equal((await connection.getLatestBlockhash()).lastValidBlockHeight,100);
    assert.equal((await connection.simulateTransaction(transaction,{...config,minContextSlot:123,
      accounts:{encoding:'base64',addresses:[String(feeAddress)]}})).value.err,null);
    transaction.sign([payer]);
    assert.equal(await connection.sendRawTransaction(transaction.serialize()),signature);
    assert.equal((await confirmPortfolioPurchase(connection,signature,100)).err,null);
    assert.deepEqual(calls,['getGenesisHash','getAccountInfo','getMultipleAccounts','getLatestBlockhash',
      'simulateTransaction','sendTransaction','getSignatureStatuses']);

    const request=(method: string,params: unknown[],headers?: HeadersInit)=>POST(new Request(endpoint,{
      method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify({jsonrpc:'2.0',id:'test',method,params}),
    }));
    assert.equal((await request('getProgramAccounts',[String(portfolioSwapProgram)])).status,400);
    assert.equal((await request('getAccountInfo',[String(payer.publicKey)])).status,400);
    assert.equal((await request('getMultipleAccounts',[Array(65).fill(String(feeAddress))])).status,400);
    assert.equal((await request('sendTransaction',[Buffer.from(new VersionedTransaction(message).serialize()).toString('base64')])).status,400);
    assert.equal((await request('getGenesisHash',[],{'sec-fetch-site':'cross-site'})).status,403);
    global.fetch=async()=>Response.json({error:'fixture-rpc-key'},{status:403});
    const unavailable=await request('getGenesisHash',[]);
    assert.equal(unavailable.status,503);
    assert(!((await unavailable.text()).includes('fixture-rpc-key')));
    delete process.env.HELIUS_API_KEY;
    assert.equal((await request('getGenesisHash',[])).status,503);
  } finally {
    global.fetch=originalFetch;
    if (oldKey === undefined) delete process.env.HELIUS_API_KEY;
    else process.env.HELIUS_API_KEY=oldKey;
  }
});

test('confirmation stops at blockhash expiry and returns a confirmed execution failure',async()=>{
  await assert.rejects(confirmPortfolioPurchase({
    getSignatureStatus:async()=>({context,value:null}), getBlockHeight:async()=>101,
  },'pending',100),/confirmation unavailable/);
  const err = {InstructionError:[0,'InsufficientFunds']};
  const status = {slot:123,confirmations:null,confirmationStatus:'finalized' as const,err};
  assert.deepEqual(await confirmPortfolioPurchase({
    getSignatureStatus:async()=>({context,value:status}), getBlockHeight:async()=>assert.fail('Already confirmed'),
  },'failed',100),status);
});

test('checkout RPC allows only canonical SOL wrap/unwrap instructions and WSOL fee account', async () => {
  const oldKey = process.env.HELIUS_API_KEY;
  const originalFetch = global.fetch;
  process.env.HELIUS_API_KEY = 'fixture-rpc-key';
  const payer = Keypair.generate();
  const stranger = Keypair.generate().publicKey;
  const wsolAta = getAssociatedTokenAddressSync(WSOL_MINT, payer.publicKey);
  const swapIx = new TransactionInstruction({
    programId: portfolioSwapProgram,
    keys: [{ pubkey: wsolFeeAddress, isSigner: false, isWritable: true }],
    data: Buffer.alloc(0),
  });
  const serialize = (instructions: TransactionInstruction[]) => Buffer.from(
    new VersionedTransaction(new TransactionMessage({ payerKey: payer.publicKey, recentBlockhash: blockhash, instructions }).compileToV0Message()).serialize(),
  ).toString('base64');
  const request = (method: string, params: unknown[]) => POST(new Request(endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 'sol-test', method, params }),
  }));
  try {
    global.fetch = async (_url, init) => {
      const { method, id } = JSON.parse(String(init?.body));
      return Response.json({
        jsonrpc: '2.0', id,
        result: method === 'getAccountInfo' ? { context, value: null } : { context, value: { err: null, logs: [] } },
      });
    };
    assert.equal((await request('getAccountInfo', [wsolFeeAddress.toBase58()])).status, 200);
    const validSolTx = serialize([
      SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: wsolAta, lamports: 100_000_000 }),
      createSyncNativeInstruction(wsolAta),
      swapIx,
      createCloseAccountInstruction(wsolAta, payer.publicKey, payer.publicKey),
    ]);
    assert.equal((await request('simulateTransaction', [validSolTx, {
      minContextSlot: 123,
      accounts: { addresses: [wsolFeeAddress.toBase58()], encoding: 'base64' },
    }])).status, 200);

    // Reject arbitrary transfer to a stranger, close to a stranger, or unrelated token approve instruction.
    for (const bad of [
      serialize([SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: stranger, lamports: 1000 }), swapIx]),
      serialize([swapIx, createCloseAccountInstruction(wsolAta, stranger, payer.publicKey)]),
      serialize([swapIx, new TransactionInstruction({ programId: TOKEN_PROGRAM_ID, keys: [{ pubkey: wsolAta, isSigner: false, isWritable: true }], data: Buffer.from([4, 1, 0, 0, 0, 0, 0, 0, 0]) })]),
    ]) {
      assert.equal((await request('simulateTransaction', [bad, {
        minContextSlot: 123,
        accounts: { addresses: [wsolFeeAddress.toBase58()], encoding: 'base64' },
      }])).status, 400);
    }
  } finally {
    global.fetch = originalFetch;
    if (oldKey === undefined) delete process.env.HELIUS_API_KEY;
    else process.env.HELIUS_API_KEY = oldKey;
  }
});
