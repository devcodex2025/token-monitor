import { NextResponse } from 'next/server';
import { processPendingPortfolioOrders } from '@/lib/portfolioOrderProcessor';
import { getAuthenticatedUser } from '@/lib/getAuthenticatedUser';

export const dynamic = 'force-dynamic';
export async function POST() {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  try {
    return NextResponse.json(await processPendingPortfolioOrders(100, user.id));
  } catch {
    return NextResponse.json({ error: 'Unable to process pending portfolio orders' }, { status: 500 });
  }
}
