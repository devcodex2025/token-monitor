import { NextRequest, NextResponse } from 'next/server';
import {
  addStockWatchlistItem,
  listStockWatchlistItems,
  removeStockWatchlistItem,
} from '@/lib/stocksDb';
import { discoverTokenizedStocks, getStockByMint } from '@/lib/tokenizedStocks';

export const dynamic = 'force-dynamic';

function guestId(request: NextRequest): string {
  const headerId = request.headers.get('x-guest-watchlist-id')?.trim();
  const cookieId = request.cookies.get('tm_stock_guest')?.value;
  const id = headerId || cookieId || 'guest';
  return id.slice(0, 128);
}

export async function GET(request: NextRequest) {
  return NextResponse.json({
    items: listStockWatchlistItems(guestId(request)),
  });
}

export async function POST(request: NextRequest) {
  try {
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
    const added = addStockWatchlistItem(
      guestId(request),
      mintAddress,
      typeof body?.name === 'string' ? body.name.trim() : null
    );
    return NextResponse.json({ added, item: asset });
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
  const body = await request.json().catch(() => ({}));
  const mintAddress =
    typeof body?.mintAddress === 'string' ? body.mintAddress.trim() : '';
  if (!mintAddress) {
    return NextResponse.json(
      { error: 'Mint address is required' },
      { status: 400 }
    );
  }
  const removed = removeStockWatchlistItem(guestId(request), mintAddress);
  return NextResponse.json({ removed });
}
