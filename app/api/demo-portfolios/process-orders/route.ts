import { NextResponse } from 'next/server';
import { processPendingPortfolioOrders } from '@/lib/portfolioOrderProcessor';

export const dynamic = 'force-dynamic';

export async function POST() {
  try {
    const result = await processPendingPortfolioOrders();
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Unable to process pending portfolio orders',
      },
      { status: 500 }
    );
  }
}
