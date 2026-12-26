import { NextResponse, type NextRequest } from 'next/server';
import { membership } from '@/lib/entitlements';
import { getAuthenticatedUser } from '@/lib/getAuthenticatedUser';
import { getHeliusApiKeyFromRequest } from '@/lib/heliusKey';

const privateResponse = { 'Cache-Control': 'private, no-store' };

export async function resolveMonitorHeliusKey(request: NextRequest) {
  const userKey = getHeliusApiKeyFromRequest(request);
  if (userKey) return userKey;

  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json(
        { error: 'Sign in to use the shared Helius key', code: 'MONITOR_SIGN_IN_REQUIRED' },
        { status: 401, headers: privateResponse },
      );
    }

    const { plan } = await membership(user.id);
    if (plan !== 'standard' && plan !== 'premium') {
      return NextResponse.json(
        {
          error: 'Standard or Premium is required to use the shared Helius key',
          code: 'MONITOR_PAID_PLAN_REQUIRED',
          upgradePath: '/pricing',
        },
        { status: 403, headers: privateResponse },
      );
    }

    return process.env.HELIUS_API_KEY;
  } catch {
    return NextResponse.json(
      { error: 'Unable to verify monitor access', code: 'MONITOR_ACCESS_UNAVAILABLE' },
      { status: 503, headers: privateResponse },
    );
  }
}
