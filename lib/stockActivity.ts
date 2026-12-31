import { Connection, type ParsedTransactionWithMeta } from '@solana/web3.js';
import bs58 from 'bs58';
import { postgres } from './postgres';
import { feeAddress, portfolioSwapProgram, USDC_MINT } from './portfolioSwap';
import { APPROVED_SWAP_FEE_BPS } from './jupiterFeePolicy';

export type StockActivity = {
  action: 'buy' | 'sell' | 'watch' | 'checkout';
  minute: number;
  symbols: string[];
};

type Purchase = { mint: string; at: number };
const usdc = USDC_MINT.toBase58();
export const activityWindow = 30 * 86_400_000;

// The fee account can also receive unrelated transfers. Match the RouteV2
// layouts used by reviewSwap and require both the fee and the buyer's receipt.
function checkoutStocks(tx: ParsedTransactionWithMeta): Purchase[] {
  if (!tx?.blockTime || tx.meta?.err !== null || tx.version !== 0) return [];
  const { accountKeys, instructions } = tx.transaction.message;
  const buyer = accountKeys[0]?.pubkey;
  const { preTokenBalances, postTokenBalances } = tx.meta;
  if (!buyer || !preTokenBalances || !postTokenBalances || tx.transaction.signatures.length !== 1) return [];
  function delta(index: number, mint: string) {
    const before = preTokenBalances?.find(b => b.accountIndex === index && b.mint === mint);
    const after = postTokenBalances?.find(b => b.accountIndex === index && b.mint === mint);
    return BigInt(after?.uiTokenAmount.amount ?? 0) - BigInt(before?.uiTokenAmount.amount ?? 0);
  }
  const feeIndex = accountKeys.findIndex(k => k.pubkey.equals(feeAddress));
  if (feeIndex < 0 || delta(feeIndex, usdc) <= 0n) return [];

  const purchases: Purchase[] = [];
  for (const ix of instructions) {
    if (!ix.programId.equals(portfolioSwapProgram) || !('accounts' in ix)) continue;
    const data = Buffer.from(bs58.decode(ix.data));
    const route = data.subarray(0, 8).toString('hex');
    const shared = route === 'd19853937cfed8e9';
    const offset = shared ? 9 : 8;
    if ((!shared && route !== 'bb64facc31c4af14') || data.length <= offset + 26 ||
        data.readUInt16LE(offset + 18) !== APPROVED_SWAP_FEE_BPS ||
        !ix.accounts[shared ? 12 : 10]?.equals(feeAddress) ||
        !ix.accounts[shared ? 1 : 0]?.equals(buyer) ||
        !ix.accounts[shared ? 6 : 3]?.equals(USDC_MINT)) continue;
    const source = ix.accounts[shared ? 2 : 1];
    const destination = ix.accounts[shared ? 5 : 2];
    const mint = ix.accounts[shared ? 7 : 4].toBase58();
    const output = postTokenBalances.find(b => b.mint === mint && b.owner === buyer.toBase58() &&
      accountKeys[b.accountIndex]?.pubkey.equals(destination));
    if (output && delta(output.accountIndex, mint) > 0n &&
        delta(accountKeys.findIndex(k => k.pubkey.equals(source)), usdc) < 0n) {
      purchases.push({ mint, at: tx.blockTime * 1000 });
    }
  }
  return purchases;
}

// Finalized receipts don't change. Keep only the last page of results, never
// whole transactions, so polling a quiet feed doesn't re-fetch every receipt.
let receipts = new Map<string, Purchase[]>();

export async function recentPurchases(since: number): Promise<Purchase[]> {
  const key = process.env.HELIUS_API_KEY?.trim();
  if (!key) return [];
  const signal = AbortSignal.timeout(4000);
  const rpc = new Connection('https://mainnet.helius-rpc.com/?api-key=' + encodeURIComponent(key), {
    disableRetryOnRateLimit: true,
    fetch: (url, options) => fetch(url, { ...options, signal, cache: 'no-store', redirect: 'error' }),
  });
  const history = await rpc.getSignaturesForAddress(feeAddress, { limit: 10 }, 'finalized');
  const signatures = history.filter(s => !s.err && s.blockTime && s.blockTime * 1000 >= since).map(s => s.signature);
  const missing = signatures.filter(signature => !receipts.has(signature));
  if (missing.length) {
    const transactions = await rpc.getParsedTransactions(missing, {
      commitment: 'finalized', maxSupportedTransactionVersion: 0,
    });
    for (const tx of transactions) {
      const signature = tx?.transaction.signatures[0];
      if (tx && signature && missing.includes(signature)) receipts.set(signature, checkoutStocks(tx));
    }
  }
  receipts = new Map([...receipts].filter(([signature]) => signatures.includes(signature)));
  return [...receipts.values()].flat();
}

// Group across users. Never select profile data, user-entered labels, trade
// amounts, wallet identifiers or precise timestamps into the public response.
export async function stockActivity(now: number, purchases: Purchase[]) {
  return await postgres.prepare(`
    WITH activity AS (
      SELECT t.side AS action, t.asset_mint AS mint, t.executed_at AS at
      FROM token_monitor.demo_portfolio_trades t
      JOIN token_monitor.demo_portfolios p ON p.id = t.portfolio_id AND p.session_id = t.session_id
      WHERE p.portfolio_type = 'stocks' AND p.status = 'active' AND t.side IN ('buy', 'sell')
      UNION ALL
      SELECT 'watch', mint_address, created_at FROM token_monitor.stock_watchlists
      UNION ALL
      SELECT 'checkout', mint, at FROM jsonb_to_recordset(?::jsonb) AS orders(mint text, at bigint)
    )
    SELECT a.action, (a.at / 60000) * 60000 AS minute,
      array_agg(DISTINCT s.underlying_ticker ORDER BY s.underlying_ticker) AS symbols
    FROM activity a JOIN token_monitor.stock_tokens s ON s.mint_address = a.mint
    WHERE a.at BETWEEN ? AND ? AND s.verification_status = 'verified'
      AND s.category = 'Tokenized stock' AND s.underlying_ticker ~ '^[A-Z0-9][A-Z0-9.-]{0,14}$'
    GROUP BY minute, a.action ORDER BY minute DESC, a.action LIMIT 12
  `).all(JSON.stringify(purchases), now - activityWindow, now) as StockActivity[];
}
