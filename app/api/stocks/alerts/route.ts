import { personalOwner, withPersonalCookie } from '@/lib/personalOwner';
import { NextRequest, NextResponse } from 'next/server';
import { canonicalMintAddress } from '@/lib/portfolioQuotes';
import { MAX_PRICE_ALERT_RULES } from '@/lib/priceAlertLimits';
import {
  createStockAlert,
  listStockAlerts,
  listStockAlertEvents,
  deleteStockAlert,
} from '@/lib/stocksDb';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const owner = await personalOwner(request);
  return withPersonalCookie(NextResponse.json({
    alerts: await listStockAlerts(owner.id),
    events: await listStockAlertEvents(owner.id),
  }), owner.newCookie);
}

export async function POST(request: NextRequest) {
  try {
    const owner = await personalOwner(request);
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
      'price_above',
      'price_below',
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
    const mintAddress = typeof body?.mintAddress === 'string' ? body.mintAddress.trim() : '';
    if ((alertType === 'price_above' || alertType === 'price_below') &&
      (!canonicalMintAddress(mintAddress) || thresholdValue === null || thresholdValue <= 0)) {
      return NextResponse.json({ error: 'A canonical Solana mint and a positive USD threshold are required' }, { status: 400 });
    }
    if ((await listStockAlerts(owner.id)).length >= MAX_PRICE_ALERT_RULES) {
      return NextResponse.json({ error: `Maximum ${MAX_PRICE_ALERT_RULES} alert definitions per owner` }, { status: 400 });
    }
    const id = await createStockAlert({
      guestId: owner.id,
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
    return withPersonalCookie(NextResponse.json({ id, created: true, evaluation: ['price_above', 'price_below'].includes(alertType) ? 'price-check' : 'unavailable' }), owner.newCookie);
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

export async function DELETE(request: NextRequest) {
  const owner = await personalOwner(request);
  const body = await request.json().catch(() => null);
  const id = Number(body?.id);
  if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ error: 'Invalid alert ID' }, { status: 400 });
  return withPersonalCookie(NextResponse.json({ removed: await deleteStockAlert(owner.id, id) }), owner.newCookie);
}
