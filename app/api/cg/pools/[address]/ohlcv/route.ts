import { NextRequest } from 'next/server';
import { cgRequest } from '@/lib/cgHttp';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, { params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  return cgRequest(request, 'ohlcv', address);
}
