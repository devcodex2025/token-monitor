import { validateSolanaAddress } from '@/lib/utils';
import { NextRequest, NextResponse } from 'next/server';
import { getHeliusApiKeyFromRequest } from '@/lib/heliusKey';
import {
  SMART_MONEY_PERIODS,
  SmartMoneyPeriod,
} from '@/lib/smartMoney';
import { getVerifiedSmartMoneyWallets } from '@/lib/smartMoneyVerification';

const PAGE_SIZE = 100;
const MAX_PAGES_PER_WALLET = 3;

interface EnhancedTransaction {
  signature: string;
  timestamp: number;
  type: string;
  accountData?: Array<{
    tokenBalanceChanges?: Array<{
      userAccount?: string;
      mint?: string;
      rawTokenAmount?: { tokenAmount?: string };
    }>;
  }>;
  events?: {
    swap?: {
      tokenOutputs?: Array<{ userAccount?: string; mint?: string }>;
    };
  };
}

interface WalletPurchases {
  address: string;
  mints: Set<string>;
  rawTransactions: number;
  historyMayBeIncomplete: boolean;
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

function isPeriod(value: unknown): value is SmartMoneyPeriod {
  return value === '24h' || value === '7d' || value === '30d' || value === '90d';
}

async function collectWalletPurchases(
  address: string,
  apiKey: string,
  cutoff: number
): Promise<WalletPurchases> {
  const mints = new Set<string>();
  let before: string | undefined;
  let rawTransactions = 0;
  let historyMayBeIncomplete = true;

  for (let page = 0; page < MAX_PAGES_PER_WALLET; page += 1) {
    const transactions = await fetchTransactions(address, apiKey, before);
    rawTransactions += transactions.length;
    if (transactions.length === 0) {
      historyMayBeIncomplete = false;
      break;
    }

    for (const tx of transactions) {
      if (!Number.isSafeInteger(tx.timestamp) || tx.timestamp <= 0 || tx.timestamp > Math.floor(Date.now() / 1000)) continue;
      if (tx.timestamp < cutoff) {
        historyMayBeIncomplete = false;
        continue;
      }
      if (tx.type?.toUpperCase() !== 'SWAP' || tx.timestamp < cutoff) continue;

      for (const output of tx.events?.swap?.tokenOutputs || []) {
        if (output.userAccount === address && output.mint && validateSolanaAddress(output.mint)) mints.add(output.mint);
      }
      for (const account of tx.accountData || []) {
        for (const change of account.tokenBalanceChanges || []) {
          if (
            change.userAccount === address &&
            change.mint && validateSolanaAddress(change.mint) &&
            Number(change.rawTokenAmount?.tokenAmount) > 0
          ) {
            mints.add(change.mint);
          }
        }
      }
    }

    before = transactions[transactions.length - 1]?.signature;
    if (transactions.length < PAGE_SIZE) {
      historyMayBeIncomplete = false;
      break;
    }
    if (transactions.some((tx) => tx.timestamp && tx.timestamp < cutoff)) break;
  }

  return { address, mints, rawTransactions, historyMayBeIncomplete };
}

async function mapWithConcurrency<T, R>(
  values: T[],
  concurrency: number,
  mapper: (value: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(values.length);
  let nextIndex = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, values.length) }, async () => {
      while (nextIndex < values.length) {
        const index = nextIndex++;
        results[index] = await mapper(values[index]);
      }
    })
  );
  return results;
}

export async function POST(request: NextRequest) {
  const apiKey = getHeliusApiKeyFromRequest(request) || process.env.HELIUS_API_KEY || '';
  if (!apiKey) {
    return NextResponse.json(
      { error: 'Helius API key is required to detect shared purchases', needsApiKey: true },
      { status: 503 }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    const period = body?.period;
    const addresses = body?.walletAddresses;
    if (!isPeriod(period)) {
      return NextResponse.json(
        { error: 'Period must be 24h, 7d, 30d, or 90d' },
        { status: 400 }
      );
    }
    if (
      !Array.isArray(addresses) ||
      addresses.length < 2 ||
      addresses.length > 20 || new Set(addresses).size !== addresses.length ||
      addresses.some((address) => typeof address !== 'string')
    ) {
      return NextResponse.json(
        { error: 'Provide between 2 and 20 watchlisted wallet addresses' },
        { status: 400 }
      );
    }

    const verified = await getVerifiedSmartMoneyWallets(apiKey);
    const allowedAddresses = new Set(verified.wallets.map((wallet) => wallet.address));
    const uniqueAddresses: string[] = addresses;
    if (uniqueAddresses.some((address) => !allowedAddresses.has(address))) {
      return NextResponse.json(
        { error: 'All addresses must belong to currently verified seed wallets' },
        { status: 400 }
      );
    }

    const cutoff = Math.floor(Date.now() / 1000) - SMART_MONEY_PERIODS[period];
    const purchases = await mapWithConcurrency(uniqueAddresses, 3, (address) =>
      collectWalletPurchases(address, apiKey, cutoff)
    );
    const purchasersByMint = new Map<string, Set<string>>();
    for (const wallet of purchases) {
      for (const mint of wallet.mints) {
        const purchasers = purchasersByMint.get(mint) || new Set<string>();
        purchasers.add(wallet.address);
        purchasersByMint.set(mint, purchasers);
      }
    }

    const overlaps = Array.from(purchasersByMint.entries())
      .filter(([, purchasers]) => purchasers.size > 1)
      .map(([mint, purchasers]) => ({
        mint,
        solscanUrl: `https://solscan.io/token/${mint}`,
        wallets: Array.from(purchasers),
      }))
      .sort((a, b) => b.wallets.length - a.wallets.length);

    return NextResponse.json({
      period,
      overlaps,
      coverage: {
        walletsQueried: purchases.length,
        walletsWithDecodedPurchases: purchases.filter((wallet) => wallet.mints.size > 0).length,
        rawTransactions: purchases.reduce((sum, wallet) => sum + wallet.rawTransactions, 0),
        walletsWithIncompleteHistory: purchases
          .filter((wallet) => wallet.historyMayBeIncomplete)
          .map((wallet) => wallet.address),
      },
      source: 'Helius decoded wallet-owned swap outputs and positive token balance changes',
      lastUpdated: Date.now(),
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    const status =
      typeof error === 'object' && error && 'status' in error &&
      typeof error.status === 'number'
        ? error.status
        : 502;
    console.error(
      'Smart Money overlap detection failed:',
      error instanceof Error ? error.message : 'Unknown overlap error'
    );
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to detect shared purchases' },
      { status }
    );
  }
}
