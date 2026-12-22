import { NextRequest } from 'next/server';
import { cgRequest } from '@/lib/cgHttp';

export const dynamic = 'force-dynamic';

export function GET(request: NextRequest, { params }: { params: { address: string } }) {
  return cgRequest(request, 'ohlcv', params.address);
}
