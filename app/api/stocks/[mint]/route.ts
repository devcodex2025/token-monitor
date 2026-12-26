import { NextRequest, NextResponse } from 'next/server';
import { canonicalSolanaAddress } from '@/lib/smartMoney';
import { discoverTokenizedStocks, getStockByMint } from '@/lib/tokenizedStocks';
import { marketHistory, fetchSolanaTokenPools } from '@/lib/coingecko';
import type { CgDexResource } from '@/types/coingecko';
import { DEX_INFO } from '@/lib/constants';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ mint: string }> }
) {
  const { mint } = await params;
  if (!canonicalSolanaAddress(mint)) {
    return NextResponse.json(
      { error: 'Invalid Solana mint address' },
      { status: 400 }
    );
  }

  try {
    const result = await discoverTokenizedStocks();
    const asset = getStockByMint(result.assets, mint);
    if (!asset) {
      return NextResponse.json(
        { error: 'Mint is not a currently verified tokenized-stock listing' },
        { status: 404 }
      );
    }

    const history = request.nextUrl.searchParams.get('history') === 'true'
      ? marketHistory(asset.coingeckoId).catch(() => []) : undefined;
    let markets: Array<{
      dexName: string;
      dexLogo: string | null;
      poolAddress: string;
      pair: string;
      priceUsd: number | null;
      liquidityUsd: number | null;
      volume24hUsd: number | null;
      url: string;
    }> = [];
    try {
      const poolResult = await fetchSolanaTokenPools(mint);
      markets = (poolResult.data || []).map((pool) => {
        const attrs = pool.attributes;
        const dexId = pool.relationships?.dex?.data?.id;
        const dex = poolResult.included?.find(
          (item): item is CgDexResource =>
            item.type === 'dex' && item.id === dexId
        );
        const baseMint = pool.relationships?.base_token?.data?.id?.replace(/^solana_/, '');
        const quoteMint = pool.relationships?.quote_token?.data?.id?.replace(/^solana_/, '');
        const price = baseMint === mint ? attrs?.base_token_price_usd : quoteMint === mint ? attrs?.quote_token_price_usd : null;
        return {
          dexName: dex?.attributes?.name || 'Unknown DEX',
          dexLogo: (() => {
            const name = dex?.attributes?.name || 'Unknown DEX';
            const info = DEX_INFO[name.toUpperCase()] ?? Object.values(DEX_INFO).find((i) => i.name === name);
            return info?.logo ?? null;
          })(),
          poolAddress: pool.attributes?.address || pool.id,
          pair: attrs?.name || 'Unknown pair',
          priceUsd: price !== null && price !== undefined && price !== '' && Number.isFinite(Number(price)) && Number(price) > 0 ? Number(price) : null,
          liquidityUsd: attrs?.reserve_in_usd
            ? Number(attrs.reserve_in_usd)
            : null,
          volume24hUsd: attrs?.volume_usd?.h24
            ? Number(attrs.volume_usd.h24)
            : null,
          url: `https://www.geckoterminal.com/solana/pools/${pool.attributes?.address || pool.id}`,
        };
      });
    } catch (error) {
      console.warn(
        'Tokenized-stock market pools unavailable:',
        error instanceof Error ? error.message : 'Unknown pool error'
      );
    }

    return NextResponse.json({
      asset,
      history: await history,
      markets,
      premiumDiscount: {
        tokenPriceUsd: asset.tokenPriceUsd,
        traditionalPriceUsd: null,
        premiumDiscountPct: null,
        status: 'unavailable',
        reason: 'No licensed traditional-equity reference feed is configured.',
      },
      sourceStatus: result.sourceStatus,
      checkedAt: result.checkedAt,
      coverageLimitations: result.coverageLimitations,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Unable to retrieve tokenized stock',
      },
      { status: 502 }
    );
  }
}
