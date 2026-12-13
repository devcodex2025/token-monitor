import { safeErrorDetails } from '@/lib/safeError';
import { cache } from 'react';
import { validateSolanaAddress } from '@/lib/utils';
import { runSingleTokenAudit } from '@/lib/walletAudit';
import { WalletTokenAuditItem } from '@/types/coingecko';

export interface TokenShareResult {
  meta?: import('./tokenDisplay').SnapshotTimes & { source: string };
  mint: string;
  token: WalletTokenAuditItem | null;
  error: string | null;
}

export const getTokenShareData = cache(
  async (mint: string): Promise<TokenShareResult> => {
    if (!validateSolanaAddress(mint)) {
      return { mint, token: null, error: 'Invalid Solana token mint address.' };
    }

    try {
      const audit = await runSingleTokenAudit({
        tokenAddress: mint,
        simulatedPositionUsd: 0,
      });
      const token = audit.tokens[0] || null;
      return token
        ? { mint, token, error: null, meta: {
            source: audit.meta.dataSource,
            tokenFetchedAt: audit.meta.marketFetchedAt,
            poolFetchedAt: audit.meta.poolFetchedAt,
            simplePriceFetchedAt: audit.meta.simplePriceFetchedAt,
          } }
        : { mint, token: null, error: 'No token data was returned by the provider.' };
    } catch (error) {
      console.error(`Failed to load share data for ${mint}:`, safeErrorDetails(error));
      return {
        mint,
        token: null,
        error: 'Live token data is currently unavailable.',
      };
    }
  }
);
