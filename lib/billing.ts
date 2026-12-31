import { randomUUID } from 'node:crypto';
import {
  Connection,
  PublicKey,
  Transaction,
  TransactionInstruction,
  VersionedTransaction,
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
import { TMR, prices, annualPrices, planPrice, planExpiry, type BillingPeriod, type PaidPlan } from './plans';
import { membership } from './entitlements';
import { concurrentPremiumExpiry, standardCredit, type StandardTerm } from './planUpgrade';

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
    annualPrices,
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

async function standardTerms(userId: string, start: number) {
  return await postgres.prepare(`
    SELECT valid_until AS "until", billing_period AS period FROM token_monitor.tmr_orders
    WHERE user_id = ? AND plan = 'standard' AND signature IS NOT NULL AND valid_until > ?
    ORDER BY valid_until
  `).all(userId, start) as StandardTerm[];
}

export async function billingAccount(userId: string) {
  const account = await membership(userId);
  if (account.source !== 'payment') return account;
  const start = account.plan === 'premium' ? account.until : Date.now();
  const terms = await standardTerms(userId, start);
  if (!terms.length) return account;
  return {
    ...account,
    standardUntil: terms[terms.length - 1].until,
    premiumCreditCents: {
      monthly: standardCredit(terms, start, planExpiry(start, 'monthly')),
      annual: standardCredit(terms, start, planExpiry(start, 'annual')),
    },
  };
}

export async function checkout(
  userId: string,
  plan: PaidPlan,
  wallet: string,
  quotedPrice: number,
  period: BillingPeriod,
) {
  if (quotedPrice !== planPrice(plan, period))
    throw new CheckoutError('The plan price changed. Reload to update prices, then request a fresh quote.');
  const config = billingConfig();
  if (!config.enabled) throw new CheckoutError('Checkout is unavailable.');
  const account = await billingAccount(userId);
  if (account.source === 'grant') throw new CheckoutError('Premium is provided by your administrator.');
  if (account.plan === 'premium' && plan === 'standard')
    throw new CheckoutError('Wait until Premium expires before purchasing Standard.');
  const payer = new PublicKey(wallet);
  const recipient = new PublicKey(config.recipient);
  if (!PublicKey.isOnCurve(payer) || payer.equals(recipient))
    throw new CheckoutError('Select another payment wallet.');
  const creditCents = plan === 'premium' && 'premiumCreditCents' in account
    ? account.premiumCreditCents[period] : 0;
  const units = await quotePlan(plan, undefined, period, creditCents);
  const rpc = await mainnet();
  const info = await rpc.getAccountInfo(mint);
  if (!info || !TOKEN_PROGRAM_ID.equals(info.owner))
    throw new CheckoutError('Cannot verify the TMR mint.');
  const program = info.owner;
  const { decimals, isInitialized } = unpackMint(mint, info, program);
  if (!isInitialized || decimals !== 9) throw new CheckoutError('Invalid TMR mint.');
  const source = getAssociatedTokenAddressSync(mint, payer, false, program);
  const destination = getAssociatedTokenAddressSync(mint, recipient, false, program);
  const sourceAccount = await rpc.getAccountInfo(source);
  const balance = sourceAccount ? (await rpc.getTokenAccountBalance(source)).value.amount : '0';
  const quote = { units: String(units), balance, creditCents };
  if (BigInt(balance) < units) return { ...quote, insufficient: true };
  const reference = randomUUID();
  const { context, value: block } = await rpc.getLatestBlockhashAndContext();
  const tx = new Transaction({ feePayer: payer, ...block }).add(
    createAssociatedTokenAccountIdempotentInstruction(payer, destination, recipient, mint, program),
    createTransferCheckedInstruction(source, mint, destination, payer, units, decimals, [], program),
    new TransactionInstruction({ programId: memo, keys: [], data: Buffer.from('TMR:' + reference) }),
  );
  // Use the same blockhash and instructions for simulation and wallet approval.
  const unsigned = new VersionedTransaction(tx.compileMessage());
  const simulation = await rpc.simulateTransaction(unsigned, {
    sigVerify: false, commitment: 'confirmed', minContextSlot: context.slot,
  });
  if (simulation.value.err !== null)
    throw new CheckoutError('Transfer simulation failed. Check your $TMR and SOL balances, then request a fresh quote.');
  const transaction = Buffer.from(unsigned.serialize()).toString('base64');
  await postgres
    .prepare(
      `INSERT INTO token_monitor.tmr_orders
    (reference,user_id,plan,payer,destination,units,created_at,billing_period,credit_cents) VALUES(?,?,?,?,?,?,?,?,?)`,
    )
    .run(reference, userId, plan, wallet, destination.toBase58(), units.toString(), Date.now(), period, creditCents);
  return {
    reference,
    transaction,
    simulated: true,
    recipient: config.recipient,
    ...quote,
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
    .get(userId, reference)) as (Order & { plan: PaidPlan; billing_period: BillingPeriod; credit_cents: number }) | undefined;
  if (!order) throw new CheckoutError('Order not found for this account.');
  if (order.signature === signature) return billingAccount(userId);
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
      // Premium starts immediately or extends Premium only. A Standard payment
      // already in flight when Premium activates queues behind the paid time.
      const latest = await postgres.prepare(`
        SELECT max(valid_until) AS "until" FROM token_monitor.tmr_orders
        WHERE user_id = ? AND signature IS NOT NULL AND valid_until > ?
          AND (plan = 'premium' OR plan = ?)
      `).get(userId, now, order.plan) as { until: number | null };
      const start = latest.until ?? now;
      // Honor the quoted credit during the payment window. A deliberately
      // deferred verification must not reuse Standard time already consumed.
      const recheckCredit = latest.until !== null || now > order.created_at + 600000;
      const until = order.credit_cents > 0 && recheckCredit
        ? concurrentPremiumExpiry(await standardTerms(userId, start), start, order.billing_period, order.credit_cents)
        : planExpiry(start, order.billing_period);
      const update = await postgres.prepare(`
        UPDATE token_monitor.tmr_orders SET signature=?,valid_until=?
        WHERE user_id=? AND reference=? AND signature IS NULL
      `).run(signature, until, userId, reference);
      if (!update.changes) {
        const saved = await postgres.prepare(
          'SELECT signature FROM token_monitor.tmr_orders WHERE user_id=? AND reference=?',
        ).get(userId, reference) as Pick<Order, 'signature'> | undefined;
        if (saved?.signature !== signature) throw new CheckoutError('Already paid.');
      }
      return billingAccount(userId);
    });
  } catch (error) {
    if ((error as { code?: string }).code === '23505') {
      throw new CheckoutError('This payment is already associated with an order.');
    }
    throw error;
  }
}
