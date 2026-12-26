import { stockSparklines } from '@/lib/coingecko';
import { revalidateTag, unstable_cache } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import { discoverTokenizedStocks } from '@/lib/tokenizedStocks';

export const dynamic = 'force-dynamic';
const stockDirectoryTag = 'public-verified-stock-directory';
class EmptyStockDirectory extends Error {}
const publicStocks = unstable_cache(async () => {
  const result = await discoverTokenizedStocks();
  if (result.assets.length === 0) throw new EmptyStockDirectory();
  return result;
}, ['public-verified-stock-directory-v1'], { revalidate: 120, tags: [stockDirectoryTag] });

export async function GET(request: NextRequest) {
  try {
    const page = Number(request.nextUrl.searchParams.get('page') || 1);
    const limit = Number(request.nextUrl.searchParams.get('limit') || 25);
    if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
      return NextResponse.json({ error: 'page must be positive and limit must be 1–100' }, { status: 400 });
    }
    const search = (request.nextUrl.searchParams.get('q') || '').trim().toLowerCase();
    const issuer = request.nextUrl.searchParams.get('issuer');
    const category = request.nextUrl.searchParams.get('category');
    const sort = request.nextUrl.searchParams.get('sort') || 'market_cap';
    const order = request.nextUrl.searchParams.get('order') === 'asc' ? 1 : -1;

    const refresh = request.nextUrl.searchParams.get('refresh') === 'true';
    const result = refresh
      ? await discoverTokenizedStocks(true)
      : await publicStocks().catch((error) => {
        if (error instanceof EmptyStockDirectory) return discoverTokenizedStocks();
        throw error;
      });
    if (refresh && result.assets.length > 0) revalidateTag(stockDirectoryTag, { expire: 0 });
    let assets = result.assets.filter((asset) => {
      if (
        search &&
        !`${asset.companyName} ${asset.tokenTicker} ${asset.underlyingTicker} ${asset.mintAddress}`
          .toLowerCase()
          .includes(search)
      ) {
        return false;
      }
      if (issuer && asset.issuer.slug !== issuer) return false;
      if (category && asset.category !== category) return false;
      return true;
    });

    assets = assets.sort((a, b) => {
      let av: number | null = null;
      let bv: number | null = null;
      if (sort === 'market_cap') {
        av = a.marketCapUsd;
        bv = b.marketCapUsd;
      } else if (sort === 'volume') {
        av = a.volume24hUsd;
        bv = b.volume24hUsd;
      } else if (sort === 'liquidity') {
        av = a.liquidityUsd;
        bv = b.liquidityUsd;
      } else if (sort === 'change24h') {
        av = a.change24hPct;
        bv = b.change24hPct;
      } else {
        av = a.tokenPriceUsd;
        bv = b.tokenPriceUsd;
      }
      if (av === null && bv === null) return 0;
      if (av === null) return 1;
      if (bv === null) return -1;
      return (av - bv) * order;
    });

    const total = assets.length;
    const offset = (page - 1) * limit;
    const rows = assets.slice(offset, offset + limit);
    const showLines = request.nextUrl.searchParams.get('sparkline') === 'true' && limit <= 3 && rows.length > 0;
    const lines = showLines
      ? await stockSparklines(rows.map(row => row.coingeckoId)).catch(() => new Map<string,number[]>())
      : null;
    return NextResponse.json({
      data: lines ? rows.map(row => ({ ...row, points: lines.get(row.coingeckoId) ?? [] })) : rows,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      checkedAt: result.checkedAt,
      sourceStatus: result.sourceStatus,
      coverageLimitations: result.coverageLimitations,
    }, { headers: { 'Cache-Control': !refresh && total > 0
      ? 'public, max-age=15, s-maxage=60, stale-while-revalidate=300'
      : 'no-store' } });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Unable to retrieve verified tokenized stocks',
      },
      { status: 502 }
    );
  }
}
