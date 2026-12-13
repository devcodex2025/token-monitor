import axios from 'axios';
import { NextRequest, NextResponse } from 'next/server';
import {
  fetchSolanaWalletBalancesWithMeta,
  fetchSolanaWalletPnlWithMeta,
  fetchSolanaWalletTrades,
  fetchSolanaWalletTransfers,
  resolveCoinGeckoConfig,
} from '@/lib/coingecko';
import { DEMO_SOLANA_WALLET_ADDRESS } from '@/lib/walletAudit';
import { validateSolanaAddress } from '@/lib/utils';
import {
  WalletBalanceItem,
  WalletProfileEndpointState,
  WalletProfileResponse,
  WalletPnlTokenItem,
  WalletTradeItem,
  WalletTransferItem,
} from '@/types/coingecko';

export const dynamic = 'force-dynamic';

function toText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return String(value);
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function errorStatus(error: unknown): number | null {
  if (axios.isAxiosError(error)) {
    return error.response?.status ?? null;
  }
  if (typeof error === 'object' && error !== null && 'status' in error) {
    const status = Number((error as { status?: unknown }).status);
    return Number.isFinite(status) ? status : null;
  }
  return null;
}

function errorMessage(error: unknown, httpStatus: number | null): string {
  if (httpStatus === 401) {
    return 'CoinGecko wallet data requires an API key. Configure the Analyst plan or higher.';
  }
  if (httpStatus === 403) {
    return 'CoinGecko wallet data is unavailable for this API plan or key.';
  }
  if (httpStatus === 429) {
    return 'CoinGecko API rate limit reached. Wait before retrying.';
  }
  if (axios.isAxiosError(error)) {
    const payload = error.response?.data as { error?: string } | undefined;
    if (payload?.error) return payload.error;
  }
  return error instanceof Error ? error.message : 'CoinGecko wallet endpoint unavailable';
}

async function settle<T>(
  request: () => Promise<unknown>,
  transform: (payload: unknown, meta: { cached: boolean; fetchedAt: number }) => T,
  cachedResponse = false
): Promise<WalletProfileEndpointState<T>> {
  try {
    const result = await request();
    const wrapped = cachedResponse ? result as { data: unknown; cached: boolean; fetchedAt: number } : null;
    const meta = { cached: wrapped?.cached ?? false, fetchedAt: wrapped?.fetchedAt ?? Date.now() };
    return {
      data: transform(wrapped ? wrapped.data : result, meta),
      status: 'ready',
      error: null,
      httpStatus: 200,
      ...meta,
    };
  } catch (error) {
    const status = errorStatus(error);
    return {
      data: null,
      status: 'unavailable',
      error: errorMessage(error, status),
      httpStatus: status,
    };
  }
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const isDemo = Boolean(body?.demo);
  const walletAddress = isDemo
    ? DEMO_SOLANA_WALLET_ADDRESS
    : String(body?.walletAddress || '').trim();

  if (!walletAddress) {
    return NextResponse.json(
      { error: 'Wallet address is required' },
      { status: 400 }
    );
  }
  if (!validateSolanaAddress(walletAddress)) {
    return NextResponse.json(
      { error: 'Invalid Solana wallet address' },
      { status: 400 }
    );
  }

  const refresh = Boolean(body?.refresh);
  const section = typeof body?.section === 'string' ? body.section : 'all';
  if (!['all', 'balances', 'trades', 'transfers', 'pnl'].includes(section)) {
    return NextResponse.json({ error: 'Invalid wallet profile section' }, { status: 400 });
  }
  const requestSection = (name: string, request: () => Promise<unknown>) =>
    () => section === 'all' || section === name ? request() : Promise.reject(new Error('Section not requested'));
  const balancePage = body?.balancePage === undefined ? 1 : Number(body.balancePage);
  const pnlPage = body?.pnlPage === undefined ? 1 : Number(body.pnlPage);
  if (![balancePage, pnlPage].every((page) => Number.isSafeInteger(page) && page >= 1 && page <= 1000)) {
    return NextResponse.json({ error: 'Invalid wallet profile page' }, { status: 400 });
  }
  const tradeCursor = typeof body?.tradeCursor === 'string' ? body.tradeCursor : undefined;
  const transferCursor =
    typeof body?.transferCursor === 'string' ? body.transferCursor : undefined;
  const cfg = resolveCoinGeckoConfig();
  if (cfg.dataSource === 'geckoterminal-public') {
    const unavailable = (
      error: string
    ): WalletProfileEndpointState<never> => ({
      data: null,
      status: 'unavailable',
      error,
      httpStatus: 401,
    });
    const response: WalletProfileResponse = {
      walletAddress,
      isDemo,
      dataSource: 'unavailable',
      generatedAt: Date.now(),
      balances: unavailable(
        'CoinGecko wallet data requires an API key and Analyst plan or higher.'
      ),
      trades: unavailable(
        'CoinGecko wallet data requires an API key and Analyst plan or higher.'
      ),
      transfers: unavailable(
        'CoinGecko wallet data requires an API key and Analyst plan or higher.'
      ),
      pnl: unavailable(
        'CoinGecko wallet data requires an API key and Analyst plan or higher.'
      ),
    };
    return NextResponse.json(response, { status: 200 });
  }

  const [balances, trades, transfers, pnl] = await Promise.all([
    settle(
      requestSection('balances', () => fetchSolanaWalletBalancesWithMeta(walletAddress, refresh, balancePage)),
      (payload, meta): {
        walletAddress: string;
        totalValueUsd: string | null;
        totalHoldings: number | null;
        networks: Array<{
          network: string;
          valueUsd: string | null;
          holdings: number | null;
          lastUpdatedAt: string | null;
        }>;
        balances: WalletBalanceItem[];
        meta: { cached: boolean; generatedAt: number };
      } => {
        const root = payload as {
          data?: { id?: string; attributes?: Record<string, unknown> };
        };
        const attrs = root?.data?.attributes;
        if (!attrs || !Array.isArray(attrs.balances) || !Array.isArray(attrs.networks)) throw new Error('CoinGecko balances response is incomplete');
        const rawBalances = attrs.balances;
        const rawNetworks = attrs.networks;

        return {
          walletAddress: toText(attrs.wallet_address) || walletAddress,
          totalValueUsd: toText(attrs.total_value_usd),
          totalHoldings: toNumber(attrs.total_holdings),
          networks: rawNetworks.map((item) => {
            const network = item as Record<string, unknown>;
            return {
              network: toText(network.network) || 'unknown',
              valueUsd: toText(network.value_usd),
              holdings: toNumber(network.holdings),
              lastUpdatedAt: toText(network.last_updated_at),
            };
          }),
          balances: rawBalances.map((item): WalletBalanceItem => {
            const balance = item as Record<string, unknown>;
            return {
              network: toText(balance.network) || 'solana',
              address: toText(balance.address) || '',
              tokenType: toText(balance.token_type) || 'spl',
              name: toText(balance.name),
              symbol: toText(balance.symbol),
              decimals:
                balance.decimals === null || balance.decimals === undefined
                  ? null
                  : toNumber(balance.decimals),
              coingeckoCoinId: toText(balance.coingecko_coin_id),
              balanceRaw: toText(balance.balance_raw),
              balance: toText(balance.balance),
              priceUsd: toText(balance.price_usd),
              valueUsd: toText(balance.value_usd),
              h24PriceChangePercentage: toText(balance.h24_price_change_percentage),
              totalReserveInUsd: toText(balance.total_reserve_in_usd),
            };
          }),
          meta: {
            cached: meta.cached,
            generatedAt: meta.fetchedAt,
          },
        };
      }, true
    ),
    settle(
      requestSection('trades', () => fetchSolanaWalletTrades(walletAddress, tradeCursor)),
      (payload): { trades: WalletTradeItem[]; nextCursor: string | null } => {
        const root = payload as { data?: unknown[]; meta?: Record<string, unknown> };
        if (!Array.isArray(root?.data)) throw new Error('CoinGecko trades response is incomplete');
        const trades = root.data.map(
          (item): WalletTradeItem => {
            const trade = item as Record<string, unknown>;
            const attrs =
              (trade.attributes as Record<string, unknown> | undefined) || {};
            return {
              id: toText(trade.id) || '',
              poolAddress: toText(attrs.pool_address) || '',
              poolDex: toText(attrs.pool_dex) || '',
              blockNumber:
                attrs.block_number === null || attrs.block_number === undefined
                  ? null
                  : toNumber(attrs.block_number),
              blockTimestamp: toText(attrs.block_timestamp),
              txHash: toText(attrs.tx_hash) || '',
              txFromAddress: toText(attrs.tx_from_address) || '',
              kind: toText(attrs.kind) || '',
              fromTokenAddress: toText(attrs.from_token_address) || '',
              toTokenAddress: toText(attrs.to_token_address) || '',
              fromTokenAmount: toText(attrs.from_token_amount),
              toTokenAmount: toText(attrs.to_token_amount),
              priceFromUsd: toText(attrs.price_from_in_usd),
              priceToUsd: toText(attrs.price_to_in_usd),
              volumeUsd: toText(attrs.volume_in_usd),
              isAnomalous: Boolean(attrs.is_anomalous),
            };
          }
        );
        return {
          trades,
          nextCursor: toText(root.meta?.next_cursor),
        };
      }
    ),
    settle(
      requestSection('transfers', () => fetchSolanaWalletTransfers(walletAddress, transferCursor)),
      (payload): { transfers: WalletTransferItem[]; nextCursor: string | null } => {
        const root = payload as { data?: unknown[]; meta?: Record<string, unknown> };
        if (!Array.isArray(root?.data)) throw new Error('CoinGecko transfers response is incomplete');
        const transfers = root.data.map(
          (item): WalletTransferItem => {
            const transfer = item as Record<string, unknown>;
            const attrs =
              (transfer.attributes as Record<string, unknown> | undefined) || {};
            return {
              id: toText(transfer.id) || '',
              blockNumber:
                attrs.block_number === null || attrs.block_number === undefined
                  ? null
                  : toNumber(attrs.block_number),
              txHash: toText(attrs.tx_hash) || '',
              direction: toText(attrs.direction) || '',
              tokenAddress: toText(attrs.token_address) || '',
              amountRaw: toText(attrs.amount_raw),
              amount: toText(attrs.amount),
              blockTimestamp: toText(attrs.block_timestamp),
              fromAddress: toText(attrs.from_address) || '',
              toAddress: toText(attrs.to_address) || '',
              name: toText(attrs.name),
              symbol: toText(attrs.symbol),
              decimals:
                attrs.decimals === null || attrs.decimals === undefined
                  ? null
                  : toNumber(attrs.decimals),
            };
          }
        );
        return {
          transfers,
          nextCursor: toText(root.meta?.next_cursor),
        };
      }
    ),
    settle(
      requestSection('pnl', () => fetchSolanaWalletPnlWithMeta(walletAddress, refresh, pnlPage)),
      (payload): {
        totalRealizedPnlUsd: string | null;
        totalUnrealizedPnlUsd: string | null;
        totalTokens: number | null;
        networks: Array<{
          network: string;
          realizedPnlUsd: string | null;
          unrealizedPnlUsd: string | null;
          tokens: number | null;
        }>;
        tokenStats: WalletPnlTokenItem[];
      } => {
        const root = payload as {
          data?: { attributes?: Record<string, unknown> };
        };
        const attrs = root?.data?.attributes;
        if (!attrs || !Array.isArray(attrs.networks) || !Array.isArray(attrs.token_stats)) throw new Error('CoinGecko PnL response is incomplete');
        const rawNetworks = attrs.networks;
        const rawTokenStats = attrs.token_stats;
        return {
          totalRealizedPnlUsd: toText(attrs.total_realized_pnl_usd),
          totalUnrealizedPnlUsd: toText(attrs.total_unrealized_pnl_usd),
          totalTokens: toNumber(attrs.total_tokens),
          networks: rawNetworks.map((item) => {
            const network = item as Record<string, unknown>;
            return {
              network: toText(network.network) || 'solana',
              realizedPnlUsd: toText(network.realized_pnl_usd),
              unrealizedPnlUsd: toText(network.unrealized_pnl_usd),
              tokens: toNumber(network.tokens),
            };
          }),
          tokenStats: rawTokenStats.map((item): WalletPnlTokenItem => {
            const token = item as Record<string, unknown>;
            return {
              network: toText(token.network) || 'solana',
              address: toText(token.address) || '',
              name: toText(token.name),
              symbol: toText(token.symbol),
              decimals:
                token.decimals === null || token.decimals === undefined
                  ? null
                  : toNumber(token.decimals),
              realizedPnlUsd: toText(token.realized_pnl_usd),
              unrealizedPnlUsd: toText(token.unrealized_pnl_usd),
              averageBuyPriceUsd: toText(token.average_buy_price_usd),
              averageSellPriceUsd: toText(token.average_sell_price_usd),
              totalBuyCount: toNumber(token.total_buy_count),
              totalSellCount: toNumber(token.total_sell_count),
              totalBuyTokenAmount: toText(token.total_buy_token_amount),
              totalSellTokenAmount: toText(token.total_sell_token_amount),
              totalBuyUsd: toText(token.total_buy_usd),
              totalSellUsd: toText(token.total_sell_usd),
            };
          }),
        };
      }, true
    ),
  ]);

  const response: WalletProfileResponse = {
    walletAddress,
    isDemo,
    dataSource: cfg.dataSource,
    generatedAt: Date.now(),
    balances,
    trades,
    transfers,
    pnl,
  };
  return NextResponse.json(response);
}
