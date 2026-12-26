import { NextRequest, NextResponse } from 'next/server';
import { GET as getTokenIntelligence } from '@/app/api/cg/token-intelligence/[mint]/route';

export const dynamic = 'force-dynamic';

const SUCCESS_HEADERS = {
  'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120',
  'X-API-Version': '1',
};

const ERROR_HEADERS = {
  'Cache-Control': 'no-store',
  'X-API-Version': '1',
};

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ mint: string }> }
) {
  const internalResponse = await getTokenIntelligence(request, context);
  const payload = await internalResponse.json();

  if (!internalResponse.ok) {
    return NextResponse.json(payload, {
      status: internalResponse.status,
      headers: ERROR_HEADERS,
    });
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return NextResponse.json(
      { error: 'Token intelligence provider returned an invalid response.' },
      { status: 502, headers: ERROR_HEADERS }
    );
  }

  return NextResponse.json(
    { ...payload, apiVersion: '1' },
    { headers: SUCCESS_HEADERS }
  );
}
