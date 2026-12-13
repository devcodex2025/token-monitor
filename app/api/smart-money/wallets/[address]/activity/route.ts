import { NextRequest, NextResponse } from 'next/server';
import { getHeliusApiKeyFromRequest } from '@/lib/heliusKey';
import {
  SMART_MONEY_PERIODS,
  SmartMoneyPeriod,
} from '@/lib/smartMoney';
import { getVerifiedSmartMoneyWallets } from '@/lib/smartMoneyVerification';

const PAGE_SIZE = 100;
const MAX_HISTORY_PAGES = 10;

interface EnhancedTransaction {
  signature: string;
  timestamp: number;
  type: string;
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
  }>;
  events?: {
    swap?: {
      tokenInputs?: Array<{ userAccount?: string; mint?: string }>;
      tokenOutputs?: Array<{ userAccount?: string; mint?: string }>;
    };
  };
}

interface WalletActivity {
  signature: string;
  timestamp: number;
  type: 'SWAP';
  tokenMints: string[];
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
  return ownedChanges || ownedTransfers || ownedSwapEvent;
}

function toWalletActivity(tx: EnhancedTransaction, wallet: string): WalletActivity {
  const tokenMints = new Set<string>();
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
      }
    }
  }
  for (const transfer of tx.tokenTransfers || []) {
    if (
      (transfer.fromUserAccount === wallet || transfer.toUserAccount === wallet) &&
      transfer.mint
    ) {
      tokenMints.add(transfer.mint);
    }
  }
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
  };
}

async function fetchTransactions(
  address: string,
  apiKey: string,
  before?: string
): Promise<EnhancedTransaction[]> {
  const url = new URL(
    `https://api.helius.xyz/v0/addresses/${encodeURIComponent(address)}/transactions`
  );
  url.searchParams.set('api-key', apiKey);
  url.searchParams.set('limit', String(PAGE_SIZE));
  url.searchParams.set('commitment', 'confirmed');
  if (before) url.searchParams.set('before', before);

  const response = await fetch(url, {
    cache: 'no-store',
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    const error = new Error(`Helius returned HTTP ${response.status}`);
    Object.assign(error, { status: response.status });
    throw error;
  }
  const data = (await response.json()) as unknown;
  if (!Array.isArray(data)) throw new Error('Helius returned an invalid transaction list');
  return data as EnhancedTransaction[];
}

function parsePeriod(value: string | null): SmartMoneyPeriod | null {
  if (value === '24h' || value === '7d' || value === '30d' || value === '90d') {
    return value;
  }
  return null;
}

export async function GET(
  request: NextRequest,
  { params }: { params: { address: string } }
) {
  const period = parsePeriod(request.nextUrl.searchParams.get('period'));
  if (!period) {
    return NextResponse.json({ error: 'Period must be 24h, 7d, 30d, or 90d' }, { status: 400 });
  }
  const apiKey = getHeliusApiKeyFromRequest(request) || process.env.HELIUS_API_KEY || '';
  if (!apiKey) {
    return NextResponse.json(
      { error: 'Helius API key is required to retrieve wallet activity', needsApiKey: true },
      { status: 503 }
    );
  }

  try {
    const verified = await getVerifiedSmartMoneyWallets(apiKey);
    if (!verified.wallets.some((wallet) => wallet.address === params.address)) {
      return NextResponse.json({ error: 'Wallet is not currently verified' }, { status: 404 });
    }

    const mode = request.nextUrl.searchParams.get('mode') === 'latest' ? 'latest' : 'history';
    const maxPages = mode === 'latest' ? 1 : MAX_HISTORY_PAGES;
    const cutoff = Math.floor(Date.now() / 1000) - SMART_MONEY_PERIODS[period];
    let before: string | undefined;
    let pagesFetched = 0;
    let rawTransactions = 0;
    let reachedCutoff = false;
    let hasMore = true;
    const activities: WalletActivity[] = [];

    while (pagesFetched < maxPages && hasMore && !reachedCutoff) {
      const transactions = await fetchTransactions(params.address, apiKey, before);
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
        if (tx.timestamp >= cutoff && isWalletSwap(tx, params.address)) {
          activities.push(toWalletActivity(tx, params.address));
        }
      }

      before = transactions[transactions.length - 1]?.signature;
      if (transactions.length < PAGE_SIZE) hasMore = false;
    }

    activities.sort((a, b) => b.timestamp - a.timestamp);
    return NextResponse.json({
      walletAddress: params.address,
      period,
      activities,
      rawTransactions,
      pagesFetched,
      hasMore: hasMore && !reachedCutoff,
      historyComplete: reachedCutoff || !hasMore,
      source: 'Helius Enhanced Transactions API; wallet-owned swap changes only',
      lastUpdated: Date.now(),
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
