import axios from 'axios';
import { NextRequest, NextResponse } from 'next/server';
import { validateSolanaAddress } from '@/lib/utils';
import {
  fetchSolanaNewPools, fetchSolanaTrendingPools, fetchSolanaPoolOhlcvDay,
  fetchSolanaPoolOhlcvHour, fetchSolanaTokensMulti, providerErrorHeaders,
  resolveCoinGeckoConfig, RADAR_CACHE_TTL_MS, WALLET_CACHE_TTL_MS,
} from '@/lib/coingecko';

const invalid = (error: string, status = 400) =>
  NextResponse.json({ error }, { status, headers: providerErrorHeaders(status) });

function reply(data: unknown, fetchedAt: number, ttl: number, extra = {}) {
  const stale = Date.now() >= fetchedAt + ttl;
  return NextResponse.json({
    data, ...extra, meta: { source: resolveCoinGeckoConfig().dataSource, fetchedAt, stale, expiresAt: fetchedAt + ttl },
  }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function cgRequest(req: NextRequest, kind: 'new' | 'trending' | 'ohlcv' | 'multi', value = '') {
  const params = req.nextUrl.searchParams;
  const refresh = params.get('refresh') === '1';
  try {
    if (kind === 'multi') {
      const addresses = value.split(',');
      if (addresses.length > 90 || !addresses.every(validateSolanaAddress)) return invalid('Expected 1–90 Solana mints.');
      const { tokens, includedPools, fetchedAt } = await fetchSolanaTokensMulti(addresses, refresh);
      const found = new Set(tokens.map(token => token.attributes.address));
      const missing = [...new Set(addresses)].filter(mint => !found.has(mint));
      if (!tokens.length || !fetchedAt) return invalid('No token data available.', 404);
      return reply(tokens, fetchedAt, WALLET_CACHE_TTL_MS, { included: [...includedPools.values()], missing });
    }
    if (kind === 'ohlcv') {
      const timeframe = params.get('timeframe') ?? 'hour';
      const limit = Number(params.get('limit') ?? '24');
      if (!validateSolanaAddress(value) || !['hour', 'day'].includes(timeframe) ||
          !Number.isInteger(limit) || limit < 1 || limit > 168) {
        return invalid('Expected a Solana pool, hour or day timeframe and limit of 1–168.');
      }
      const load = timeframe === 'hour' ? fetchSolanaPoolOhlcvHour : fetchSolanaPoolOhlcvDay;
      const { data, fetchedAt } = await load(value, limit, 1, refresh);
      const candles = data?.attributes?.ohlcv_list;
      if (!Array.isArray(candles) || !candles.every(row => Array.isArray(row) && row.length === 6 && row.every(Number.isFinite))) {
        return invalid('Invalid provider candles.', 502);
      }
      if (!candles.length) return invalid('No pool candles available.', 404);
      return reply(data, fetchedAt, RADAR_CACHE_TTL_MS);
    }
    const page = Number(params.get('page') ?? '1');
    if (!Number.isInteger(page) || page < 1 || page > 10) return invalid('Expected page 1–10.');
    const load = kind === 'new' ? fetchSolanaNewPools : fetchSolanaTrendingPools;
    const { data, included, fetchedAt } = await load(page, refresh);
    if (!Array.isArray(data)) return invalid('Invalid provider pool list.', 502);
    return reply(data, fetchedAt, RADAR_CACHE_TTL_MS, { included });
  } catch (error) {
    const status = axios.isAxiosError(error) && error.response?.status || 502;
    return invalid(status === 429 ? 'Provider rate limit reached.' : 'Onchain provider unavailable.', status);
  }
}
