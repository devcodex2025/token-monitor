import { NextRequest } from 'next/server';
import { cgRequest } from '@/lib/cgHttp';

export const dynamic = 'force-dynamic';

export function GET(request: NextRequest, { params }: { params: { addresses: string } }) {
  return cgRequest(request, 'multi', params.addresses);
}
