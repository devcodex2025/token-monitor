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

export const dynamic = 'force-dynamic';

export async function GET() {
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
}

export async function POST(request: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json(
      { error: 'Authentication required', code: 'AUTH_REQUIRED' },
      { status: 401 }
    );
  }
  try {
    const body = await request.json();
    const portfolioType =
      body?.portfolioType === 'stocks' ||
      body?.portfolioType === 'crypto'
        ? body.portfolioType as PortfolioType
        : null;
    if (!portfolioType) {
      return NextResponse.json(
        { error: 'portfolioType must be stocks or crypto' },
        { status: 400 }
      );
    }
    const startingCapitalCents =
      body?.startingCapitalUsd !== undefined
        ? parseUsdToCents(body.startingCapitalUsd)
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
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Unable to create demo portfolio',
      },
      { status: 400 }
    );
  }
}
