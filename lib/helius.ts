import { safeErrorDetails } from '@/lib/safeError';
import axios from 'axios';
import crypto from 'node:crypto';
import { HeliusTransaction } from '../types';

interface HistoryResult {
  data: HeliusTransaction[];
  headers: Record<string, unknown>;
  status: number;
  fetchedAt: number;
  cached: boolean;
}
interface HistoryAdmission {
  coalescingKey: string;
  reserve: () => Promise<{ deadline: number; release: () => Promise<void>; expired: () => Error }>;
}
const state = globalThis as unknown as {
  __heliusHistoryCache?: Map<string, { result: HistoryResult; expiresAt: number }>;
  __heliusHistoryPending?: Map<string, Promise<HistoryResult>>;
  __heliusCooldown?: Map<string, { until: number; error: unknown }>;
};
const cache = state.__heliusHistoryCache ??= new Map();
const pending = state.__heliusHistoryPending ??= new Map();
const cooldowns = state.__heliusCooldown ??= new Map();
const HISTORY_CACHE_MS = 10_000;

function retryDelay(value: unknown): number {
  if (typeof value !== 'number' && typeof value !== 'string') return 60_000;
  const seconds = Number(value);
  const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(String(value)) - Date.now();
  return Number.isFinite(ms) ? Math.max(1000, Math.min(300_000, ms)) : 60_000;
}

export class HeliusService {
  private apiKey: string;
  private keyFingerprint: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
    this.keyFingerprint = crypto.createHash('sha256').update(apiKey).digest('hex');
  }

  async getTransactionHistory(tokenAddress: string, options: { before?: string; until?: string; limit?: number } = {}): Promise<HeliusTransaction[]> {
    return (await this.getTransactionHistoryWithMeta(tokenAddress, options)).data;
  }

  async getTransactionHistoryWithMeta(
    tokenAddress: string,
    options: { before?: string; until?: string; limit?: number } = {},
    admission?: HistoryAdmission,
  ): Promise<HistoryResult> {
    const limit = options.limit || 100;
    const cacheKey = `${this.keyFingerprint}:${tokenAddress}:${limit}:${options.before || ''}:${options.until || ''}`;
    const canCache = !options.before && !options.until;
    const hit = canCache ? cache.get(cacheKey) : null;
    if (hit && hit.expiresAt > Date.now()) {
      cache.delete(cacheKey); cache.set(cacheKey, hit);
      return { ...hit.result, cached: true };
    }
    if (hit) cache.delete(cacheKey);
    const paused = cooldowns.get(this.keyFingerprint);
    if (paused && paused.until > Date.now()) throw paused.error;
    if (paused) cooldowns.delete(this.keyFingerprint);
    const pendingKey = admission ? `shared:${admission.coalescingKey}:${cacheKey}` : cacheKey;
    const existing = pending.get(pendingKey);
    if (existing) return existing;
    const request = (async (): Promise<HistoryResult> => {
      const lease = await admission?.reserve();
      try {
        const timeout = lease ? Math.min(15_000, Math.floor(lease.deadline - performance.now())) : 15_000;
        if (lease && timeout <= 0) throw lease.expired();
        const response = await axios.get(`https://api.helius.xyz/v0/addresses/${encodeURIComponent(tokenAddress)}/transactions`, {
          params: { 'api-key': this.apiKey, limit, commitment: 'confirmed', ...(options.before ? { before: options.before } : {}), ...(options.until ? { until: options.until } : {}) }, timeout,
          ...(lease ? { maxRedirects: 0, signal: AbortSignal.timeout(timeout) } : {}),
        });
        if (!Array.isArray(response.data)) throw new Error('Helius transaction history response is incomplete');
        const result: HistoryResult = { data: response.data, headers: response.headers || {}, status: response.status, fetchedAt: Date.now(), cached: false };
        if (canCache) {
          cache.set(cacheKey, { result, expiresAt: result.fetchedAt + HISTORY_CACHE_MS });
          while (cache.size > 100) { const oldest = cache.keys().next().value; if (oldest === undefined) break; cache.delete(oldest); }
        }
        return result;
      } catch (error) {
        if (axios.isAxiosError(error) && error.response?.status === 429) cooldowns.set(this.keyFingerprint, { until: Date.now() + retryDelay(error.response.headers?.['retry-after']), error });
        console.error('Error fetching transaction history:', safeErrorDetails(error));
        throw error;
      } finally {
        await lease?.release();
      }
    })();
    pending.set(pendingKey, request);
    try { return await request; }
    finally { if (pending.get(pendingKey) === request) pending.delete(pendingKey); }
  }

  async getEnhancedTransaction(signature: string): Promise<HeliusTransaction | null> {
    try {
      const response = await axios.post('https://api.helius.xyz/v0/transactions/', { transactions: [signature] },
        { params: { 'api-key': this.apiKey }, headers: { 'Content-Type': 'application/json' }, timeout: 15_000 });
      return response.data?.[0] || null;
    } catch (error) {
      console.error('Error fetching enhanced transaction:', safeErrorDetails(error));
      return null;
    }
  }

  async getTransactionBySignature(signature: string): Promise<HeliusTransaction | null> { return this.getEnhancedTransaction(signature); }
  async parseWebhookData(data: unknown): Promise<HeliusTransaction[]> { return Array.isArray(data) ? data : [data as HeliusTransaction]; }
}
