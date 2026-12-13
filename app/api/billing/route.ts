import { CheckoutError } from '@/lib/tmrQuote';
import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/getAuthenticatedUser';
import { membership } from '@/lib/entitlements';
import { billingConfig, checkout, verifyPayment } from '@/lib/billing';

export const dynamic = 'force-dynamic';
export async function GET() {
  const user = await getAuthenticatedUser();
  return NextResponse.json(
    { ...billingConfig(), account: user ? await membership(user.id) : null },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}

export async function POST(req: Request) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  const body = await req.json().catch(() => null);
  try {
    if (
      body?.action === 'prepare' &&
      ['standard', 'premium'].includes(body.plan) &&
      typeof body.wallet === 'string' &&
      (body.period === undefined || body.period === 'monthly' || body.period === 'annual')
    ) {
      return NextResponse.json(
        await checkout(user.id, body.plan, body.wallet, body.price, body.period ?? 'monthly'),
      );
    }
    if (
      body?.action === 'verify' &&
      typeof body.reference === 'string' &&
      typeof body.signature === 'string' &&
      /^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(body.signature)
    ) {
      const account = await verifyPayment(user.id, body.reference, body.signature);
      return NextResponse.json({ account }, { status: account ? 200 : 202 });
    }
    return NextResponse.json({ error: 'Invalid checkout request.' }, { status: 400 });
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof CheckoutError
            ? e.message
            : 'Payment service unavailable. Check your transaction before retrying.',
      },
      { status: e instanceof CheckoutError ? 409 : 503 },
    );
  }
}
