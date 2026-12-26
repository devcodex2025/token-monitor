import { NextRequest, NextResponse } from 'next/server';
import { unstable_cache } from 'next/cache';
import { getHeliusApiKeyFromRequest } from '@/lib/heliusKey';
import {
  SMART_MONEY_PERIODS,
  SmartMoneyPeriod,
} from '@/lib/smartMoney';
import { getSmartMoneyDirectory } from '@/lib/smartMoneyVerification';

const PAGE_SIZE = 100;
const MAX_HISTORY_PAGES = 10;
const SOL_MINT = 'So11111111111111111111111111111111111111112';

interface SwapToken {
  userAccount?: string;
  mint?: string;
  rawTokenAmount?: { tokenAmount?: string; decimals?: number };
}

interface EnhancedTransaction {
  signature: string;
  timestamp: number;
  type: string;
  source?: string;
  feePayer?: string;
  accountData?: Array<{
    tokenBalanceChanges?: Array<{
      userAccount?: string;
      mint?: string;
      rawTokenAmount?: { tokenAmount?: string; decimals?: number };
    }>;
  }>;
  tokenTransfers?: Array<{
    fromUserAccount?: string;
    toUserAccount?: string;
    mint?: string;
    tokenAmount?: number;
  }>;
  events?: {
    swap?: {
      tokenInputs?: SwapToken[];
      tokenOutputs?: SwapToken[];
      nativeInput?: { account?: string; amount?: string | number };
      nativeOutput?: { account?: string; amount?: string | number };
    };
  };
}

interface WalletActivity {
  signature: string;
  timestamp: number;
  type: 'SWAP';
  tokenMints: string[];
  source: string | null;
  sent: Array<{ mint: string; amount: number | null }>;
  received: Array<{ mint: string; amount: number | null }>;
}

function isWalletSwap(tx: EnhancedTransaction, wallet: string): boolean {
  if (tx.type?.toUpperCase() !== 'SWAP') return false;
  const ownedChanges = (tx.accountData || []).some((account) =>
    (account.tokenBalanceChanges || []).some((change) => {
      const amount = Number(change.rawTokenAmount?.tokenAmount);
      return change.userAccount === wallet && Boolean(change.mint) &&
        Number.isFinite(amount) && amount !== 0;
    })
  );
  const ownedTransfers = (tx.tokenTransfers || []).some((transfer) =>
    transfer.fromUserAccount === wallet || transfer.toUserAccount === wallet
  );
  const swapEvents = [
    ...(tx.events?.swap?.tokenInputs || []),
    ...(tx.events?.swap?.tokenOutputs || []),
  ];
  const ownedSwapEvent = swapEvents.some((token) => token.userAccount === wallet);
  const swap = tx.events?.swap;
  return ownedChanges || ownedTransfers || ownedSwapEvent ||
    swap?.nativeInput?.account === wallet || swap?.nativeOutput?.account === wallet;
}

function decodeAmount(raw?: SwapToken['rawTokenAmount']): number | null {
  const decimals = raw?.decimals;
  const amount = Number(raw?.tokenAmount);
  if (decimals === undefined || !Number.isInteger(decimals) || decimals < 0 || decimals > 255 || !Number.isFinite(amount)) return null;
  const units = amount / 10 ** decimals;
  return Number.isFinite(units) ? units : null;
}

function toWalletActivity(tx: EnhancedTransaction, wallet: string): WalletActivity {
  const tokenMints = new Set<string>();
  const balanceDeltas = new Map<string, number>();
  const transferDeltas = new Map<string, number>();
  for (const account of tx.accountData || []) {
    for (const change of account.tokenBalanceChanges || []) {
      const amount = Number(change.rawTokenAmount?.tokenAmount);
      if (
        change.userAccount === wallet &&
        change.mint &&
        Number.isFinite(amount) &&
        amount !== 0
      ) {
        tokenMints.add(change.mint);
        const units = decodeAmount(change.rawTokenAmount);
        if (units !== null) balanceDeltas.set(change.mint, (balanceDeltas.get(change.mint) ?? 0) + units);
      }
    }
  }
  for (const transfer of tx.tokenTransfers || []) {
    if (
      (transfer.fromUserAccount === wallet || transfer.toUserAccount === wallet) &&
      transfer.mint
    ) {
      tokenMints.add(transfer.mint);
      if (typeof transfer.tokenAmount === 'number' && Number.isFinite(transfer.tokenAmount) && transfer.tokenAmount > 0) {
        const incoming = transfer.toUserAccount === wallet ? transfer.tokenAmount : 0;
        const outgoing = transfer.fromUserAccount === wallet ? transfer.tokenAmount : 0;
        transferDeltas.set(transfer.mint, (transferDeltas.get(transfer.mint) ?? 0) + incoming - outgoing);
      }
    }
  }

  const swap = tx.events?.swap;
  function legs(tokens: SwapToken[] | undefined, native: { account?: string; amount?: number | string } | undefined, sign: number) {
    const amounts = new Map<string, number | null>();
    for (const token of tokens || []) {
      if (token.userAccount !== wallet || !token.mint) continue;
      const decoded = decodeAmount(token.rawTokenAmount);
      const current = amounts.get(token.mint);
      amounts.set(token.mint, decoded === null || current === null ? null : (current ?? 0) + Math.abs(decoded));
    }
    if (native?.account === wallet && !amounts.has(SOL_MINT)) {
      const raw = Number(native.amount);
      if (raw > 0 && Number.isFinite(raw)) amounts.set(SOL_MINT, raw / 1e9);
    }
    if (!amounts.size) {
      for (const [mint, units] of new Map([...transferDeltas, ...balanceDeltas])) {
        if (Math.sign(units) === sign) amounts.set(mint, Math.abs(units));
      }
    }
    return Array.from(amounts, ([mint, amount]) => ({ mint, amount }));
  }
  const sent = legs(swap?.tokenInputs, swap?.nativeInput, -1);
  const received = legs(swap?.tokenOutputs, swap?.nativeOutput, 1);
  for (const token of [
    ...(tx.events?.swap?.tokenInputs || []),
    ...(tx.events?.swap?.tokenOutputs || []),
  ]) {
    if (token.userAccount === wallet && token.mint) tokenMints.add(token.mint);
  }

  return {
    signature: tx.signature,
    timestamp: tx.timestamp,
    type: 'SWAP',
    tokenMints: Array.from(tokenMints),
    source: tx.source || null,
    sent,
    received,
  };
}

async function fetchTransactions(
  address: string,
  apiKey: string,
  before?: string,
  swapsOnly = false,
): Promise<{ transactions: EnhancedTransaction[]; fetchedAt: number }> {
  const url = new URL(
    `https://api.helius.xyz/v0/addresses/${encodeURIComponent(address)}/transactions`
  );
  url.searchParams.set('api-key', apiKey);
  url.searchParams.set('limit', String(PAGE_SIZE));
  url.searchParams.set('commitment', 'confirmed');
  if (swapsOnly) url.searchParams.set('type', 'SWAP');
  if (before) url.searchParams.set('before-signature', before);

  const response = await fetch(url, {
    cache: 'no-store',
    signal: AbortSignal.timeout(6_000),
  });
  if (!response.ok) {
    const error = new Error(`Helius returned HTTP ${response.status}`);
    Object.assign(error, { status: response.status });
    throw error;
  }
  const data = (await response.json()) as unknown;
  if (!Array.isArray(data)) throw new Error('Helius returned an invalid transaction list');
  return { transactions: data as EnhancedTransaction[], fetchedAt: Date.now() };
}

const fetchRecentTransactions = unstable_cache(
  (address: string, before?: string) => fetchTransactions(address, process.env.HELIUS_API_KEY!, before, true),
  ['smart-money-helius-swap-page-v2'],
  { revalidate: 20 },
);

function parsePeriod(value: string | null): SmartMoneyPeriod | null {
  if (value === '24h' || value === '7d' || value === '30d' || value === '90d') {
    return value;
  }
  return null;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ address: string }> }
) {
  const { address } = await params;
  const period = parsePeriod(request.nextUrl.searchParams.get('period'));
  if (!period) {
    return NextResponse.json({ error: 'Period must be 24h, 7d, 30d, or 90d' }, { status: 400 });
  }
  const privateKey = getHeliusApiKeyFromRequest(request);
  const apiKey = privateKey || process.env.HELIUS_API_KEY || '';
  if (!apiKey) {
    return NextResponse.json(
      { error: 'Helius API key is required to retrieve wallet activity', needsApiKey: true },
      { status: 503 }
    );
  }

  try {
    const verified = await getSmartMoneyDirectory(privateKey);
    if (!verified.wallets.some((wallet) => wallet.address === address)) {
      return NextResponse.json({ error: 'Wallet is not currently verified' }, { status: 404 });
    }

    const mode = request.nextUrl.searchParams.get('mode');
    const maxPages = mode === 'latest' || mode === 'page' ? 1 : MAX_HISTORY_PAGES;
    const cutoff = Math.floor(Date.now() / 1000) - SMART_MONEY_PERIODS[period];
    let before = request.nextUrl.searchParams.get('before') || undefined;
    if (before && (mode !== 'page' || !/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(before))) {
      return NextResponse.json({ error: 'Invalid activity cursor' }, { status: 400 });
    }
    let pagesFetched = 0;
    let rawTransactions = 0;
    let reachedCutoff = false;
    let hasMore = true;
    let lastUpdated = 0;
    const activities: WalletActivity[] = [];

    while (pagesFetched < maxPages && hasMore && !reachedCutoff) {
      const { transactions, fetchedAt } = !privateKey && maxPages === 1
        ? await fetchRecentTransactions(address, before)
        : await fetchTransactions(address, apiKey, before, maxPages === 1);
      if (!lastUpdated) lastUpdated = fetchedAt;
      pagesFetched += 1;
      rawTransactions += transactions.length;
      if (transactions.length === 0) {
        hasMore = false;
        break;
      }

      for (const tx of transactions) {
        if (tx.timestamp && tx.timestamp < cutoff) {
          reachedCutoff = true;
          continue;
        }
        if (tx.timestamp >= cutoff && isWalletSwap(tx, address)) {
          activities.push(toWalletActivity(tx, address));
        }
      }

      const next = transactions[transactions.length - 1]?.signature;
      if (transactions.length < PAGE_SIZE || !next || next === before) hasMore = false;
      before = next;
    }

    activities.sort((a, b) => b.timestamp - a.timestamp);
    return NextResponse.json({
      walletAddress: address,
      period,
      activities,
      rawTransactions,
      pagesFetched,
      hasMore: hasMore && !reachedCutoff,
      nextCursor: hasMore && !reachedCutoff ? before ?? null : null,
      historyComplete: reachedCutoff || !hasMore,
      source: 'Helius Enhanced Transactions API; wallet-owned swap changes only',
      lastUpdated,
    });
  } catch (error) {
    const status =
      typeof error === 'object' && error && 'status' in error &&
      typeof error.status === 'number'
        ? error.status
        : 502;
    console.error(
      'Smart Money activity request failed:',
      error instanceof Error ? error.message : 'Unknown activity error'
    );
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to retrieve wallet activity' },
      { status }
    );
  }
}
