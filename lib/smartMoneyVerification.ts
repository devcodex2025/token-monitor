import { unstable_cache } from 'next/cache';
import {
  SMART_MONEY_CANDIDATES,
  SmartMoneyCandidate,
  VerifiedSmartMoneyWallet,
  canonicalSolanaAddress,
  profileConfirmsCandidate,
} from '@/lib/smartMoney';

interface VerificationSnapshot {
  wallets: VerifiedSmartMoneyWallet[];
  excludedCount: number;
  checkedAt: number;
  rpcSource: string;
}

interface RpcResult {
  accounts: Array<unknown | null>;
  source: string;
}

const CACHE_TTL_MS = 10 * 60 * 1000;
const STALE_TTL_MS = 30 * 60 * 1000;
const PROFILE_CONCURRENCY = 10;
const PROFILE_TIMEOUT_MS = 3_500;

let verificationCache: VerificationSnapshot | null = null;
let verificationPending: Promise<VerificationSnapshot> | null = null;

async function getAccountInfoBatch(apiKey: string): Promise<RpcResult> {
  const configuredRpc = process.env.SOLANA_RPC_URL;
  const endpoints: Array<{ url: string; source: string }> = configuredRpc
    ? [{ url: configuredRpc, source: 'Configured Solana RPC' }]
    : apiKey
      ? [{
          url: `https://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(apiKey)}`,
          source: 'Helius Solana RPC',
        }]
      : [{
          url: 'https://api.mainnet-beta.solana.com',
          source: 'Solana mainnet RPC',
        }];

  if (configuredRpc && apiKey) {
    endpoints.push({
      url: `https://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(apiKey)}`,
      source: 'Helius Solana RPC',
    });
  }

  let lastError: Error | null = null;
  for (const endpoint of endpoints) {
    try {
      const response = await fetch(endpoint.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 'smart-money-seed-check',
          method: 'getMultipleAccounts',
          params: [
            SMART_MONEY_CANDIDATES.map((candidate) => candidate.address),
            { commitment: 'confirmed', encoding: 'base64' },
          ],
        }),
        cache: 'no-store',
        signal: AbortSignal.timeout(5_000),
      });
      if (!response.ok) {
        lastError = new Error(`Solana RPC returned HTTP ${response.status}`);
        continue;
      }

      const payload = (await response.json()) as {
        error?: { message?: string };
        result?: { value?: Array<unknown | null> };
      };
      if (payload.error || !Array.isArray(payload.result?.value)) {
        lastError = new Error(payload.error?.message || 'Solana RPC returned an invalid response');
        continue;
      }
      if (payload.result.value.length !== SMART_MONEY_CANDIDATES.length) {
        lastError = new Error('Solana RPC returned an incomplete account list');
        continue;
      }
      return { accounts: payload.result.value, source: endpoint.source };
    } catch (error) {
      lastError = error instanceof Error ? error : new Error('Solana RPC request failed');
    }
  }

  throw lastError || new Error('Solana RPC request failed');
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

async function confirmPublicProfile(
  candidate: SmartMoneyCandidate
): Promise<boolean> {
  const response = await fetch(`https://subglow.io/trader/${candidate.address}`, {
    headers: { accept: 'text/html' },
    next: { revalidate: 300 },
    signal: AbortSignal.timeout(PROFILE_TIMEOUT_MS),
  });
  if (!response.ok || new URL(response.url).hostname !== 'subglow.io') return false;
  return profileConfirmsCandidate(await response.text(), candidate);
}

export async function getVerifiedSmartMoneyWallets(
  apiKey: string,
  forceRefresh = false
): Promise<VerificationSnapshot> {
  if (!forceRefresh && verificationCache) {
    const age = Date.now() - verificationCache.checkedAt;
    if (age < CACHE_TTL_MS) {
      return verificationCache;
    }
    if (age < STALE_TTL_MS) {
      if (!verificationPending) {
        verificationPending = runSmartMoneyVerification(apiKey)
          .catch(() => verificationCache!)
          .finally(() => { verificationPending = null; });
      }
      return verificationCache;
    }
  }
  if (!forceRefresh && verificationPending) {
    return verificationPending;
  }

  const task = runSmartMoneyVerification(apiKey);
  verificationPending = task;
  try {
    return await task;
  } finally {
    if (verificationPending === task) verificationPending = null;
  }
}

const publicDirectory = unstable_cache(
  () => getVerifiedSmartMoneyWallets(process.env.HELIUS_API_KEY || ''),
  ['smart-money-public-directory-v1'],
  { revalidate: 300 },
);

export function getSmartMoneyDirectory(privateKey?: string | null, refresh = false) {
  return privateKey || refresh
    ? getVerifiedSmartMoneyWallets(privateKey || process.env.HELIUS_API_KEY || '', refresh)
    : publicDirectory();
}

async function runSmartMoneyVerification(apiKey: string): Promise<VerificationSnapshot> {

  const canonicalAddresses = SMART_MONEY_CANDIDATES.map((candidate) =>
    canonicalSolanaAddress(candidate.address)
  );
  if (canonicalAddresses.some((address) => !address)) {
    throw new Error('Seed list contains an invalid or non-canonical Solana address');
  }
  if (new Set(canonicalAddresses).size !== SMART_MONEY_CANDIDATES.length) {
    throw new Error('Seed list contains duplicate Solana addresses');
  }

  const [rpcResult, profileResults] = await Promise.all([
    getAccountInfoBatch(apiKey),
    mapWithConcurrency(SMART_MONEY_CANDIDATES, PROFILE_CONCURRENCY, (candidate) =>
      confirmPublicProfile(candidate).catch(() => false),
    ),
  ]);
  if (!rpcResult.accounts.some(Boolean)) {
    throw new Error('Solana RPC did not confirm any candidate wallet accounts');
  }

  const verifiedAt = Date.now();
  const wallets = SMART_MONEY_CANDIDATES
    .filter((_, index) => Boolean(rpcResult.accounts[index]) && profileResults[index])
    .map((candidate): VerifiedSmartMoneyWallet => ({
      ...candidate,
      avatarUrl: `https://cdn.kolscan.io/profiles/${candidate.address}.png`,
      kolscanUrl: `https://kolscan.io/account/${candidate.address}`,
      subglowUrl: `https://subglow.io/trader/${candidate.address}`,
      solscanUrl: `https://solscan.io/account/${candidate.address}`,
      verificationStatus: 'public-label-identity-unverified',
      verificationSource: 'Subglow public profile; label attributed to Kolscan',
      verifiedAt,
      rpcSource: rpcResult.source,
    }));

  if (wallets.length === 0) {
    throw new Error('No candidate passed the public-profile association checks');
  }

  verificationCache = {
    wallets,
    excludedCount: SMART_MONEY_CANDIDATES.length - wallets.length,
    checkedAt: verifiedAt,
    rpcSource: rpcResult.source,
  };
  return verificationCache;
}

export function clearSmartMoneyVerificationCache(): void {
  verificationCache = null;
}
