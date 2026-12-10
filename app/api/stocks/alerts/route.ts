import { NextRequest, NextResponse } from 'next/server';
import {
  createStockAlert,
  listStockAlerts,
} from '@/lib/stocksDb';

export const dynamic = 'force-dynamic';

function guestId(request: NextRequest): string {
  const id =
    request.headers.get('x-guest-watchlist-id')?.trim() ||
    request.cookies.get('tm_stock_guest')?.value ||
    'guest';
  return id.slice(0, 128);
}

export async function GET(request: NextRequest) {
  return NextResponse.json({
    alerts: listStockAlerts(guestId(request)),
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const alertType =
      typeof body?.alertType === 'string' ? body.alertType.trim() : '';
    if (!alertType) {
      return NextResponse.json(
        { error: 'Alert type is required' },
        { status: 400 }
      );
    }
    const allowedTypes = new Set([
      'new_stock',
      'new_etf',
      'new_issuer',
      'issuer_asset',
      'company_asset',
      'price_threshold',
      'price_move',
      'premium',
      'liquidity',
      'volume',
      'authority_change',
    ]);
    if (!allowedTypes.has(alertType)) {
      return NextResponse.json(
        { error: 'Unsupported alert type' },
        { status: 400 }
      );
    }
    const cooldownMinutes =
      Number.isFinite(Number(body?.cooldownMinutes))
        ? Math.max(5, Math.min(10080, Number(body.cooldownMinutes)))
        : 60;
    const thresholdValue =
      body?.thresholdValue !== null &&
      body?.thresholdValue !== undefined &&
      Number.isFinite(Number(body.thresholdValue))
        ? Number(body.thresholdValue)
        : null;
    const id = createStockAlert({
      guestId: guestId(request),
      mintAddress:
        typeof body?.mintAddress === 'string'
          ? body.mintAddress.trim() || null
          : null,
      issuerSlug:
        typeof body?.issuerSlug === 'string'
          ? body.issuerSlug.trim() || null
          : null,
      alertType,
      thresholdValue,
      cooldownMinutes,
    });
    return NextResponse.json({ id, created: true });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Unable to create stock alert',
      },
      { status: 400 }
    );
  }
}
