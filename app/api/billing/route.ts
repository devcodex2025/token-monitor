import { CheckoutError } from '@/lib/tmrQuote';
import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/getAuthenticatedUser';
import { membership } from '@/lib/entitlements';
import { billingConfig, checkout, verifyPayment } from '@/lib/billing';
import { readRequestJson, RequestJsonError } from '@/lib/requestJson';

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
  try {
    const payload = await readRequestJson(req, 2048);
    const body = payload && typeof payload === 'object' && !Array.isArray(payload)
      ? payload as Record<string, unknown> : {};
    if (
      body?.action === 'prepare' &&
      (body.plan === 'standard' || body.plan === 'premium') &&
      typeof body.wallet === 'string' &&
      /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(body.wallet) &&
      typeof body.price === 'number' &&
      (body.period === undefined || body.period === 'monthly' || body.period === 'annual')
    ) {
      return NextResponse.json(
        await checkout(user.id, body.plan, body.wallet, body.price, body.period ?? 'monthly'),
      );
    }
    if (
      body?.action === 'verify' &&
      typeof body.reference === 'string' &&
      /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(body.reference) &&
      typeof body.signature === 'string' &&
      /^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(body.signature)
    ) {
      const account = await verifyPayment(user.id, body.reference, body.signature);
      return NextResponse.json({ account }, { status: account ? 200 : 202 });
    }
    return NextResponse.json({ error: 'Invalid checkout request.' }, { status: 400 });
  } catch (e) {
    if (e instanceof RequestJsonError) return NextResponse.json({ error: e.message }, { status: e.status });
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
