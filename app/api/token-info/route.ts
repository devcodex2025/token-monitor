import { safeErrorDetails } from '@/lib/safeError';
import { NextRequest, NextResponse } from 'next/server';
import axios from 'axios';
import { getHeliusApiKeyFromRequest } from '@/lib/heliusKey';
import { extractRateLimit } from '@/lib/heliusRateLimit';
import { fetchSolanaTokensMulti } from '@/lib/coingecko';
import { validateSolanaAddress } from '@/lib/utils';

export async function GET(req: NextRequest) {
  const searchParams = req.nextUrl.searchParams;
  const address = searchParams.get('address');
  if (!address || !validateSolanaAddress(address)) {
    return NextResponse.json({ error: 'A valid Solana token address is required' }, { status: 400 });
  }

  // CoinGecko is sufficient only when all fields used by the monitor are present.
  // An unindexed or partial token continues through the existing Helius path.
  try {
    const result = await fetchSolanaTokensMulti([address]);
    const token = result.tokens.find((item) => item.attributes?.address === address)?.attributes;
    if (token && typeof token.name === 'string' && token.name.trim() && typeof token.symbol === 'string' && token.symbol.trim() &&
      typeof token.decimals === 'number' && Number.isInteger(token.decimals) && token.decimals >= 0 &&
      typeof token.image_url === 'string' && token.image_url.trim()) {
      return NextResponse.json({ name: token.name, symbol: token.symbol, image: token.image_url,
        decimals: token.decimals, rateLimit: null, source: result.dataSource, fetchedAt: result.fetchedAt });
    }
  } catch (error) {
    console.warn('CoinGecko token metadata unavailable; trying Helius:', safeErrorDetails(error));
  }

  const apiKey = getHeliusApiKeyFromRequest(req) || process.env.HELIUS_API_KEY;
  if (!apiKey) {
    const usingUserKey = Boolean(getHeliusApiKeyFromRequest(req));
    const message = usingUserKey 
      ? 'Helius API key not configured' 
      : 'Server rate limit exceeded. Please provide your own Helius API key to continue.';
    return NextResponse.json({ error: message, needsApiKey: !usingUserKey }, { status: 500 });
  }

  try {
    const response = await axios.post(
      `https://mainnet.helius-rpc.com/?api-key=${apiKey}`,
      {
        jsonrpc: '2.0',
        id: 'token-info',
        method: 'getAsset',
        params: {
          id: address,
        },
      }
    );
    const rateLimit = extractRateLimit(response.headers || {});

    // JSON-RPC failures can arrive with HTTP 200. They do not establish that
    // the requested token is missing; never expose the upstream error payload.
    if (response.data?.error) {
      return NextResponse.json({ error: 'Token metadata provider unavailable' }, { status: 502 });
    }

    if (response.data?.result) {
      const asset = response.data.result;
      const metadata = asset.content?.metadata;
      const links = asset.content?.links;

      return NextResponse.json({
        name: metadata?.name || 'Unknown Token',
        symbol: metadata?.symbol || 'UNKNOWN',
        image: links?.image || '',
        decimals: typeof asset.token_info?.decimals === 'number' ? asset.token_info.decimals : null,
        rateLimit,
        source: 'helius',
        fetchedAt: Date.now(),
      });
    }

    return NextResponse.json({ error: 'Token not found' }, { status: 404 });
  } catch (error) {
    console.error('Error fetching token info:', safeErrorDetails(error));
    if (axios.isAxiosError(error) && error.response) {
      const rateLimit = extractRateLimit(error.response.headers || {});
      const status = error.response.status || 500;
      const usingUserKey = Boolean(getHeliusApiKeyFromRequest(req));
      
      let message = 'Failed to fetch token info';
      if (status === 429) {
        message = usingUserKey 
          ? 'Your Helius API rate limit exceeded. Please try again later.'
          : 'Server rate limit exceeded. Please provide your own Helius API key to continue.';
      } else if (status === 403) {
        message = usingUserKey
          ? 'Your Helius API key is not authorized'
          : 'Server API key issue. Please provide your own Helius API key to continue.';
      }
      
      return NextResponse.json({ error: message, rateLimit, needsApiKey: !usingUserKey && (status === 429 || status === 403) }, { status });
    }
    return NextResponse.json({ error: 'Failed to fetch token info' }, { status: 500 });
  }
}
