import { randomUUID } from 'node:crypto';
import {
  Connection,
  PublicKey,
  Transaction,
  TransactionInstruction,
  type ParsedTransactionWithMeta,
} from '@solana/web3.js';
import {
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
  unpackMint,
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedInstruction,
} from '@solana/spl-token';
import { postgres } from './postgres';
import { CheckoutError, quotePlan } from './tmrQuote';
import { TMR, prices, planPrice, planExpiry, type BillingPeriod, type PaidPlan } from './plans';
import { membership } from './entitlements';

const mint = new PublicKey(TMR);
const memo = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');

export function billingConfig() {
  const recipient = process.env.TMR_RECIPIENT?.trim() || '';
  let enabled = false;
  try {
    enabled = PublicKey.isOnCurve(new PublicKey(recipient)) && recipient !== TMR;
  } catch {
    /* Unconfigured checkout */
  }
  return {
    enabled,
    recipient: enabled ? recipient : '',
    prices,
    annualPrices: {
      free: 0,
      standard: planPrice('standard', 'annual'),
      premium: planPrice('premium', 'annual'),
    },
  };
}

async function mainnet() {
  const rpc = new Connection(
    process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com',
    'confirmed',
  );
  if ((await rpc.getGenesisHash()) !== '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d')
    throw new CheckoutError('Solana mainnet required.');
  return rpc;
}

export async function checkout(
  userId: string,
  plan: PaidPlan,
  wallet: string,
  quotedPrice: number,
  period: BillingPeriod,
) {
  const config = billingConfig();
  if (!config.enabled || quotedPrice !== planPrice(plan, period))
    throw new CheckoutError('Checkout unavailable or price changed. Reload plans.');
  if ((await membership(userId)).plan !== 'free') throw new CheckoutError('You already have an active plan.');
  const payer = new PublicKey(wallet);
  const recipient = new PublicKey(config.recipient);
  if (!PublicKey.isOnCurve(payer) || payer.equals(recipient))
    throw new CheckoutError('Select another payment wallet.');
  const units = await quotePlan(plan, undefined, period);
  const rpc = await mainnet();
  const info = await rpc.getAccountInfo(mint);
  if (!info || !TOKEN_PROGRAM_ID.equals(info.owner))
    throw new CheckoutError('Cannot verify the TMR mint.');
  const program = info.owner;
  const { decimals } = unpackMint(mint, info, program);
  if (decimals !== 9) throw new CheckoutError('Invalid TMR mint.');
  const source = getAssociatedTokenAddressSync(mint, payer, false, program);
  const destination = getAssociatedTokenAddressSync(mint, recipient, false, program);
  const account = await rpc.getAccountInfo(source);
  const balance = account ? (await rpc.getTokenAccountBalance(source)).value.amount : '0';
  if (BigInt(balance) < units) return { units: String(units), balance, insufficient: true };
  const reference = randomUUID();
  const block = await rpc.getLatestBlockhash();
  const tx = new Transaction({ feePayer: payer, ...block }).add(
    createAssociatedTokenAccountIdempotentInstruction(payer, destination, recipient, mint, program),
    createTransferCheckedInstruction(source, mint, destination, payer, units, decimals, [], program),
    new TransactionInstruction({ programId: memo, keys: [], data: Buffer.from('TMR:' + reference) }),
  );
  const transaction = tx.serialize({ requireAllSignatures: false }).toString('base64');
  await postgres
    .prepare(
      `INSERT INTO token_monitor.tmr_orders
    (reference,user_id,plan,payer,destination,units,created_at,billing_period) VALUES(?,?,?,?,?,?,?,?)`,
    )
    .run(reference, userId, plan, wallet, destination.toBase58(), units.toString(), Date.now(), period);
  return {
    reference,
    transaction,
    units: String(units),
    balance,
    expires: Date.now() + 45000,
    ...block,
  };
}

type Order = {
  reference: string;
  payer: string;
  destination: string;
  units: string;
  created_at: number;
  signature: string | null;
};
export function matchesPayment(order: Order, tx: ParsedTransactionWithMeta) {
  if (
    !tx.meta ||
    tx.meta.err ||
    !tx.blockTime ||
    tx.blockTime * 1000 < order.created_at - 60000 ||
    tx.blockTime * 1000 > order.created_at + 600000
  )
    return false;
  const { accountKeys, instructions } = tx.transaction.message;
  if (!accountKeys[0]?.signer || accountKeys[0].pubkey.toBase58() !== order.payer) return false;
  const memos = instructions.filter((ix) => ix.programId.equals(memo));
  if (memos.length !== 1 || !('parsed' in memos[0]) || memos[0].parsed !== 'TMR:' + order.reference)
    return false;
  const index = accountKeys.findIndex((k) => k.pubkey.toBase58() === order.destination);
  const after = tx.meta.postTokenBalances?.find((b) => b.accountIndex === index && b.mint === TMR);
  const before = tx.meta.preTokenBalances?.find((b) => b.accountIndex === index);
  if (
    !after ||
    BigInt(after.uiTokenAmount.amount) - BigInt(before?.uiTokenAmount.amount ?? '0') !==
      BigInt(order.units)
  )
    return false;
  return instructions.some((ix) => {
    if (!('parsed' in ix) || !TOKEN_PROGRAM_ID.equals(ix.programId)) return false;
    const data = ix.parsed?.info;
    return (
      ix.parsed?.type === 'transferChecked' &&
      data?.authority === order.payer &&
      data.mint === TMR &&
      data.destination === order.destination &&
      data.tokenAmount?.amount === order.units
    );
  });
}

export async function verifyPayment(userId: string, reference: string, signature: string) {
  const order = (await postgres
    .prepare('SELECT * FROM token_monitor.tmr_orders WHERE user_id=? AND reference=?')
    .get(userId, reference)) as (Order & { billing_period: BillingPeriod }) | undefined;
  if (!order) throw new CheckoutError('Order not found for this account.');
  if (order.signature === signature) return membership(userId);
  if (order.signature) throw new CheckoutError('Already paid.');
  const rpc = await mainnet();
  const tx = await rpc.getParsedTransaction(signature, {
    commitment: 'finalized',
    maxSupportedTransactionVersion: 0,
  });
  if (!tx) return null;
  if (tx.meta?.err) return { failed: true };
  if (tx.transaction.signatures[0] !== signature || !matchesPayment(order, tx))
    throw new CheckoutError('Payment could not be matched. Check the transaction before retrying.');
  try {
    return await postgres.transaction(async () => {
      const now = Date.now();
      const latest = await postgres.prepare(
        'SELECT max(valid_until) AS "until" FROM token_monitor.tmr_orders WHERE user_id = ? AND signature IS NOT NULL AND valid_until > ?',
      ).get(userId, now) as { until: number | null };
      const update = await postgres.prepare(`
        UPDATE token_monitor.tmr_orders SET signature=?,valid_until=?
        WHERE user_id=? AND reference=? AND signature IS NULL
      `).run(signature, planExpiry(latest.until ?? now, order.billing_period), userId, reference);
      if (!update.changes) {
        const saved = await postgres.prepare(
          'SELECT signature FROM token_monitor.tmr_orders WHERE user_id=? AND reference=?',
        ).get(userId, reference) as Pick<Order, 'signature'> | undefined;
        if (saved?.signature !== signature) throw new CheckoutError('Already paid.');
      }
      return membership(userId);
    });
  } catch (error) {
    if ((error as { code?: string }).code === '23505') {
      throw new CheckoutError('This payment is already associated with an order.');
    }
    throw error;
  }
}
