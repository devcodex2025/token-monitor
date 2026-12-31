import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ComputeBudgetProgram, Connection, Keypair, PublicKey, TransactionMessage } from '@solana/web3.js';
import { AccountLayout, AccountState, MintLayout, TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID, createAssociatedTokenAccountIdempotentInstruction, getAssociatedTokenAddressSync } from '@solana/spl-token';
import { portfolioBatch, allocatePortfolio, checkPortfolioAvailability, checkSwapAvailability, feeAddress, PortfolioReviewError, prepareAssetSwap, preparePortfolio, USDC_MINT, wsolFeeAddress, WSOL_MINT } from '../lib/portfolioSwap';
import { JupiterBuildQuoteError } from '../lib/jupiterBuildQuote';
import { SWAP_FEE_AUTHORITY } from '../lib/jupiterFeePolicy';

const payer=Keypair.generate().publicKey;
const mints=['JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN','DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263','EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm'];
const rows=mints.map((mint,i)=>({mint,weight:['50','30','20'][i]}));
test('allocate the entire budget in native units; reject invalid or dust imports',()=>{
  const result=allocatePortfolio(rows,'1000');
  assert.equal(result.fee,5000000n);
  assert.deepEqual(result.legs.map(l=>l.amount),[500000000n,300000000n,200000000n]);
  assert.equal(feeAddress.toBase58(),'H6gj9yptxVDHujdSCgXfMbJ99eUDEWqSh9ynNHVW3uL1');
  for(const bad of [[],rows.slice(0,2),[rows[0],rows[0]],[{mint:String(USDC_MINT),weight:'100'}]]) {
    assert.throws(()=>allocatePortfolio(bad,'100'));
  }
  assert.throws(()=>allocatePortfolio(rows,'0.001'));
});
const asset = new PublicKey(mints[0]);
const feeOwner=new PublicKey(SWAP_FEE_AUTHORITY);
const info=(data:Buffer)=>({data,owner:TOKEN_PROGRAM_ID,executable:false,lamports:2039280,rentEpoch:0});
function token(mint:PublicKey,owner:PublicKey,amount:bigint,state=AccountState.Initialized){
  const data=Buffer.alloc(AccountLayout.span);
  AccountLayout.encode({mint,owner,amount,delegateOption:0,delegate:PublicKey.default,state,isNativeOption:0,
    isNative:0n,delegatedAmount:0n,closeAuthorityOption:0,closeAuthority:PublicKey.default},data);
  return info(data);
}
test('checkout availability distinguishes RPC failure, a missing or invalid fee account, and mainnet readiness',async()=>{
  const getGenesisHash=async()=> '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d';
  const check=(account: ReturnType<typeof token> | null)=>checkPortfolioAvailability({
    getGenesisHash,
    getAccountInfo:async(address,commitment)=>{
      assert(address.equals(feeAddress));
      assert.equal(commitment,'confirmed');
      return account;
    },
  });
  assert.equal(await checkPortfolioAvailability({getGenesisHash,
    getAccountInfo:async()=>{throw new Error('HTTP 403');}}),'rpc-unavailable');
  assert.equal(await checkPortfolioAvailability({getGenesisHash:async()=> 'devnet',
    getAccountInfo:async()=>{assert.fail('must not check the fee account on devnet');}}),'wrong-network');
  assert.equal(await check(null),'fee-account-missing');
  assert.equal(await check(token(USDC_MINT,payer,0n)),'fee-account-invalid');
  assert.equal(await check(token(asset,feeOwner,0n)),'fee-account-invalid');
  assert.equal(await check(token(USDC_MINT,feeOwner,0n,AccountState.Frozen)),'fee-account-invalid');
  assert.equal(await check(token(USDC_MINT,feeOwner,0n)),'ready');
});
const mint=Buffer.alloc(MintLayout.span);
MintLayout.encode({mintAuthorityOption:0,mintAuthority:PublicKey.default,supply:99999999999n,decimals:6,
  isInitialized:true,freezeAuthorityOption:0,freezeAuthority:PublicKey.default},mint);
function rpc(failure:string) {
  const outputProgram = failure==='2022' || failure==='wrongProgram' ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
  const mintInfo = {...info(mint),owner:outputProgram};
  const missingFee = ['missing','missingFeeCredit','missingFeeRent','missingFeeSolDebit','missingFeeSimulation'].includes(failure);
  return {
    getMultipleAccountsInfo:async()=>[mintInfo],
    getGenesisHash:async()=> '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d',
    getMultipleAccountsInfoAndContext:async()=>({context:{slot:99},value:[
      token(USDC_MINT,payer,100000000n),missingFee?null:token(USDC_MINT,feeOwner,0n),null,mintInfo]}),
    getLatestBlockhash:async()=>({blockhash:PublicKey.default.toBase58(),lastValidBlockHeight:100}),
    getBalance:async()=>100000000, getMinimumBalanceForRentExemption:async()=>2039280,
    getFeeForMessage:async()=>({value:6400}),
    simulateTransaction:async()=>({value:{err:['simulation','missingFeeSimulation'].includes(failure)?{}:null, accounts:[
      {lamports:100000000-2039280-6400-(missingFee && failure!=='missingFeeSolDebit'?2039280:0)},
      ...[token(USDC_MINT,payer,0n),{...token(USDC_MINT,feeOwner,['credit','missingFeeCredit'].includes(failure)?0n:500000n),
        lamports:failure==='missingFeeRent'?2039281:2039280},
        token(asset,payer,failure==='underfill'?1n:200000000n)].map((a,i)=>({...a,owner:String(i===2 ? outputProgram : a.owner),data:[a.data.toString('base64'),'base64']}))
    ]}}),
  } as unknown as Connection;
}
test('simulation gates unsigned checkout and rejects fee, destination and output tampering',async()=>{
  const original=global.fetch;
  try {
    for(const failure of ['','2022','wrongProgram','missing','missingFeeCredit','missingFeeRent','missingFeeSolDebit',
      'missingFeeSimulation','fee','destination','credit','underfill','simulation','writable','system',
      'widerRoute','noCompactRoute','noRoute','rateLimit']){
      const accountLimits: string[] = [];
      global.fetch=async url=>{
        const params=new URL(String(url)).searchParams;
        assert.equal(params.get('platformFeeBps'),'50');
        assert.equal(params.get('feeAccount'),String(feeAddress));
        assert.equal(params.get('amount'),'100000000');
        const limit=params.get('maxAccounts')!;
        accountLimits.push(limit);
        if (failure==='rateLimit') return new Response(null,{status:429});
        if (failure==='noRoute' || (failure==='noCompactRoute' && limit==='24')) {
          return Response.json({error:'Not tradable'},{status:400});
        }
        const program=new PublicKey('JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4');
        const data=Buffer.from('bb64facc31c4af1400e1f5050000000000c2eb0b0000000032003200000001000000e410270001','hex');
        if(failure==='fee') data[26]=0;
        const outputProgram = failure==='2022' ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
        const keys=[payer,getAssociatedTokenAddressSync(USDC_MINT,payer),
          failure==='destination'?feeAddress:getAssociatedTokenAddressSync(asset,payer,false,outputProgram),
          USDC_MINT,asset,TOKEN_PROGRAM_ID,outputProgram,program,
          PublicKey.findProgramAddressSync([Buffer.from('__event_authority')],program)[0],program,feeAddress,
          failure==='system' || (failure==='widerRoute' && limit==='24') ? PublicKey.default : payer];
        return Response.json({inputMint:String(USDC_MINT),outputMint:String(asset),inAmount:'100000000',
          outAmount:'200000000',otherAmountThreshold:'199000000',swapMode:'ExactIn',transactionVersion:0,
          slippageBps:50,priceImpactPct:'0.001',routePlan:[{swapInfo:{}}],computeBudgetInstructions:[],
          setupInstructions:[],otherInstructions:[],blockhashWithMetadata:{blockhash:Array(32).fill(0),lastValidBlockHeight:100},
          swapInstruction:{programId:String(program),data:data.toString('base64'),
            accounts:keys.map((key,i)=>({pubkey:String(key),isSigner:i===0,isWritable:[1,2,10].includes(i) || (i===11 && failure==='writable')}))}});
      };
      const request=preparePortfolio(rpc(failure),payer,[{mint:mints[0],weight:'100'}],'100');
      if (failure==='rateLimit') {
        await assert.rejects(request,(error:unknown)=>error instanceof JupiterBuildQuoteError && error.kind==='rate_limited');
        assert.deepEqual(accountLimits,['24']);
      } else if (failure==='noRoute') {
        await assert.rejects(request,(error:unknown)=>error instanceof PortfolioReviewError && error.mint===mints[0]);
        assert.deepEqual(accountLimits,['24','32']);
      } else if(failure && !['2022','missing','widerRoute','noCompactRoute'].includes(failure)) await assert.rejects(request);
      else {
        const order=await request;
        assert.deepEqual(accountLimits,['widerRoute','noCompactRoute'].includes(failure)?['24','32']:['24']);
        assert.equal(order.fee,500000n);
        const {instructions}=TransactionMessage.decompile(order.transaction.message);
        const feeCreation=createAssociatedTokenAccountIdempotentInstruction(payer,feeAddress,feeOwner,USDC_MINT);
        const createsFee=failure==='missing';
        assert.equal(instructions.length,createsFee?5:4);
        assert.equal(order.newAccounts,createsFee?2:1);
        assert.equal(order.feeAccountRent,createsFee?2039280:0);
        assert.equal(order.solCost,6400+(createsFee?2:1)*2039280);
        if (createsFee) assert.deepEqual(instructions[2],feeCreation);
        else assert(instructions.every(ix=>!ix.programId.equals(feeCreation.programId) || !ix.keys[1]?.pubkey.equals(feeAddress)));
        assert(order.transaction.signatures[0].every(b=>!b));
      }
    }
  } finally {global.fetch=original}
});

test('grouped checkout preserves all amounts, fees and remainders without rescaling',async()=>{
  const assets=Array.from({length:50},(_,i)=>({mint:String(new PublicKey(new Uint8Array(32).fill(i+1))),weight:'2'}));
  const plan=allocatePortfolio(assets,'151.77');
  for(const size of [1,2,3,4,5]){
    const groups=[];
    for(let start=0;start<assets.length;start+=size) groups.push(portfolioBatch(plan,start,size));
    assert.deepEqual(groups.flatMap(g=>g.legs),plan.legs);
    assert.equal(groups.reduce((sum,g)=>sum+g.total,0n),151770000n);
    assert.equal(groups.reduce((sum,g)=>sum+g.fee,0n),plan.fee);
  }
  for(const [start,size] of [[0,6],[1,0],[-1,3],[50,1],[1.5,2]]) assert.throws(()=>portfolioBatch(plan,start,size));
  await assert.rejects(preparePortfolio(rpc(''),payer,assets,'151.77'),/separate transactions/);
});

test('single-asset swap supports USDC and SOL with tight CU limit, exact WSOL fee, and cleanup', async () => {
  const original = global.fetch;
  const payerWsol = getAssociatedTokenAddressSync(WSOL_MINT, payer);
  const program = new PublicKey('JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4');
  const eventAuth = PublicKey.findProgramAddressSync([Buffer.from('__event_authority')], program)[0];
  const mintInfo = { ...info(mint), owner: TOKEN_PROGRAM_ID };
  const makeSwapResponse = (inputMint: PublicKey, inAmount: bigint, feeAcc: PublicKey, includeCleanup: boolean) => {
    const data = Buffer.alloc(39);
    Buffer.from('bb64facc31c4af14', 'hex').copy(data, 0);
    data.writeBigUInt64LE(inAmount, 8);
    data.writeBigUInt64LE(200_000_000n, 16);
    data.writeUInt16LE(50, 24);
    data.writeUInt16LE(50, 26);
    data.writeUInt16LE(0, 28);
    data.writeUInt32LE(1, 30);
    const source = getAssociatedTokenAddressSync(inputMint, payer);
    const dest = getAssociatedTokenAddressSync(asset, payer);
    const keys = [payer, source, dest, inputMint, asset, TOKEN_PROGRAM_ID, TOKEN_PROGRAM_ID, program, eventAuth, program, feeAcc];
    return Response.json({
      inputMint: inputMint.toBase58(),
      outputMint: asset.toBase58(),
      inAmount: String(inAmount),
      outAmount: '200000000',
      otherAmountThreshold: '199000000',
      swapMode: 'ExactIn',
      transactionVersion: 0,
      slippageBps: 50,
      priceImpactPct: '0.001',
      routePlan: [{ swapInfo: {} }],
      computeBudgetInstructions: [],
      setupInstructions: [],
      cleanupInstruction: includeCleanup ? {
        programId: TOKEN_PROGRAM_ID.toBase58(),
        data: Buffer.from([9]).toString('base64'),
        accounts: [
          { pubkey: payerWsol.toBase58(), isSigner: false, isWritable: true },
          { pubkey: payer.toBase58(), isSigner: false, isWritable: true },
          { pubkey: payer.toBase58(), isSigner: true, isWritable: false },
        ],
      } : null,
      otherInstructions: [],
      blockhashWithMetadata: { blockhash: Array(32).fill(0), lastValidBlockHeight: 100 },
      swapInstruction: {
        programId: program.toBase58(),
        data: data.toString('base64'),
        accounts: keys.map((key, i) => ({ pubkey: key.toBase58(), isSigner: i === 0, isWritable: [1, 2, 10].includes(i) })),
      },
    });
  };
  try {
    assert.equal(await checkSwapAvailability({
      getGenesisHash: async () => '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d',
      getAccountInfo: async (address) => { assert(address.equals(wsolFeeAddress)); return null; },
    }, 'SOL'), 'fee-account-missing');

    // SOL swap with missing WSOL fee ATA and missing payer WSOL ATA (created + closed atomically).
    let simCount = 0;
    let lastCuUnits = 0;
    const solAmount = 100_000_000n;
    const solFee = 500_000n;
    const rent = 754_475;
    global.fetch = async (url, init) => {
      assert.equal((init?.headers as Record<string, string>)['x-client-platform'], 'devtools.skills.integrating-jupiter');
      const params = new URL(String(url)).searchParams;
      assert.equal(params.get('feeAccount'), wsolFeeAddress.toBase58());
      return makeSwapResponse(WSOL_MINT, solAmount, wsolFeeAddress, true);
    };
    const solRpc = {
      getMultipleAccountsInfo: async () => [mintInfo],
      getGenesisHash: async () => '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d',
      getMultipleAccountsInfoAndContext: async () => ({ context: { slot: 10 }, value: [null, null, null, mintInfo] }),
      getLatestBlockhash: async () => ({ blockhash: PublicKey.default.toBase58(), lastValidBlockHeight: 100 }),
      getBalance: async () => 500_000_000,
      getMinimumBalanceForRentExemption: async () => rent,
      getFeeForMessage: async () => ({ value: simCount === 0 ? 6400 : 5150 }),
      simulateTransaction: async (tx: { message: Parameters<typeof TransactionMessage.decompile>[0] }) => {
        const decompiled = TransactionMessage.decompile(tx.message);
        lastCuUnits = decompiled.instructions[0].data.readUInt32LE(1);
        const networkFee = simCount === 0 ? 6400 : 5150;
        simCount++;
        return {
          value: {
            err: null,
            unitsConsumed: 120_000,
            accounts: [
              { lamports: 500_000_000 - Number(solAmount) - networkFee - rent * 2 },
              { lamports: 0, executable: false, owner: '11111111111111111111111111111111', data: ['', 'base64'], rentEpoch: 0 },
              { ...token(WSOL_MINT, feeOwner, solFee), lamports: rent + Number(solFee), owner: TOKEN_PROGRAM_ID.toBase58(), data: [token(WSOL_MINT, feeOwner, solFee).data.toString('base64'), 'base64'] },
              { ...token(asset, payer, 200_000_000n), lamports: rent, owner: TOKEN_PROGRAM_ID.toBase58(), data: [token(asset, payer, 200_000_000n).data.toString('base64'), 'base64'] },
            ],
          },
        };
      },
    } as unknown as Connection;
    const solOrder = await prepareAssetSwap(solRpc, payer, { inputAsset: 'SOL', outputMint: asset.toBase58(), amount: solAmount });
    assert.equal(simCount, 2);
    assert.equal(lastCuUnits, 150_000);
    assert.equal(solOrder.fee, solFee);
    assert.equal(solOrder.temporaryWsolAccount, true);
    assert.equal(solOrder.feeAccountRent, rent);
    assert.equal(solOrder.newAccounts, 2);
    assert.equal(solOrder.solCost, 5150 + rent * 2);
    assert.equal(ComputeBudgetProgram.programId.toBase58(), TransactionMessage.decompile(solOrder.transaction.message).instructions[0].programId.toBase58());

    // Same-asset swaps fail cleanly before hitting network.
    await assert.rejects(prepareAssetSwap(solRpc, payer, { inputAsset: 'USDC', outputMint: USDC_MINT.toBase58(), amount: 1_000_000n }), /Switch payment asset/);
    await assert.rejects(prepareAssetSwap(solRpc, payer, { inputAsset: 'SOL', outputMint: WSOL_MINT.toBase58(), amount: 100_000_000n }), /Switch payment asset/);
  } finally {
    global.fetch = original;
  }
});
