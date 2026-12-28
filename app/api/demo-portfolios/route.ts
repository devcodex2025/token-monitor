import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/getAuthenticatedUser';
import {
  createOrGetPortfolio,
  getPortfolioByType,
  listUserPortfolios,
  type PortfolioType,
} from '@/lib/portfolioDb';
import { parseUsdToCents } from '@/lib/portfolioAccounting';
import { membership } from '@/lib/entitlements';
import { readRequestJson, RequestJsonError } from '@/lib/requestJson';
import { safeErrorDetails } from '@/lib/safeError';

export const dynamic = 'force-dynamic';

function unavailable(error: unknown) {
  console.error('Demo portfolio request failed:', safeErrorDetails(error));
  return NextResponse.json({ error: 'Demo portfolios are temporarily unavailable.' }, {
    status: 503, headers: { 'Cache-Control': 'private, no-store' },
  });
}

export async function GET() {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json(
        { error: 'Authentication required', code: 'AUTH_REQUIRED' },
        { status: 401 }
      );
    }
    const [portfolios, access] = await Promise.all([listUserPortfolios(user.id), membership(user.id)]);
    return NextResponse.json({ portfolios, plan: access.plan }, {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    return unavailable(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json(
        { error: 'Authentication required', code: 'AUTH_REQUIRED' },
        { status: 401 }
      );
    }
    const body = await readRequestJson(request, 4096);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'A JSON object is required' }, { status: 400 });
    }
    const portfolioType =
      'portfolioType' in body && (body.portfolioType === 'stocks' || body.portfolioType === 'crypto')
        ? body.portfolioType as PortfolioType
        : null;
    if (!portfolioType) {
      return NextResponse.json(
        { error: 'portfolioType must be stocks or crypto' },
        { status: 400 }
      );
    }
    const startingCapitalCents =
      'startingCapitalUsd' in body
        ? typeof body.startingCapitalUsd === 'string' || typeof body.startingCapitalUsd === 'number'
          ? parseUsdToCents(body.startingCapitalUsd) : null
        : parseUsdToCents('100000');
    if (
      startingCapitalCents === null ||
      startingCapitalCents < 1000n ||
      startingCapitalCents > 100_000_000n
    ) {
      return NextResponse.json(
        {
          error:
            'Starting virtual capital must be between $10.00 and $1,000,000.00',
        },
        { status: 400 }
      );
    }
    const existing = await getPortfolioByType(user.id, portfolioType);
    const portfolio = existing || await createOrGetPortfolio({
      userId: user.id,
      portfolioType,
      startingCapitalCents,
    });
    return NextResponse.json({
      portfolio,
      demo: true,
    }, { status: existing ? 200 : 201 });
  } catch (error) {
    if (error instanceof RequestJsonError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return unavailable(error);
  }
}
