import { personalOwner, withPersonalCookie } from '@/lib/personalOwner';
import { NextRequest, NextResponse } from 'next/server';
import {
  addStockWatchlistItem,
  listStockWatchlistItems,
  removeStockWatchlistItem,
} from '@/lib/stocksDb';
import { discoverTokenizedStocks, getStockByMint } from '@/lib/tokenizedStocks';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const owner = await personalOwner(request);
    return withPersonalCookie(NextResponse.json({
      items: await listStockWatchlistItems(owner.id),
    }), owner.newCookie);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to load watchlist', items: [] },
      { status: 503 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const owner = await personalOwner(request);
    const body = await request.json();
    const mintAddress =
      typeof body?.mintAddress === 'string' ? body.mintAddress.trim() : '';
    if (!mintAddress) {
      return NextResponse.json(
        { error: 'Mint address is required' },
        { status: 400 }
      );
    }
    const result = await discoverTokenizedStocks();
    const asset = getStockByMint(result.assets, mintAddress);
    if (!asset) {
      return NextResponse.json(
        { error: 'Only currently verified tokenized stocks can be watched' },
        { status: 404 }
      );
    }
    const added = await addStockWatchlistItem(
      owner.id,
      mintAddress,
      typeof body?.name === 'string' ? body.name.trim() : null
    );
    return withPersonalCookie(NextResponse.json({ added, item: asset }), owner.newCookie);
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Unable to update the stock watchlist',
      },
      { status: 400 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const owner = await personalOwner(request);
  const body = await request.json().catch(() => ({}));
  const mintAddress =
    typeof body?.mintAddress === 'string' ? body.mintAddress.trim() : '';
  if (!mintAddress) {
    return NextResponse.json(
      { error: 'Mint address is required' },
      { status: 400 }
    );
  }
  const removed = await removeStockWatchlistItem(owner.id, mintAddress);
  return withPersonalCookie(NextResponse.json({ removed }), owner.newCookie);
}
