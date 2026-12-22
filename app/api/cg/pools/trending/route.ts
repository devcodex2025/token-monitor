import { NextRequest } from 'next/server';
import { cgRequest } from '@/lib/cgHttp';

export const dynamic = 'force-dynamic';

export function GET(request: NextRequest) {
  return cgRequest(request, 'trending');
}
