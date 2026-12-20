import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/getAuthenticatedUser';
import { postgres } from '@/lib/postgres';
import { SMART_MONEY_CANDIDATES } from '@/lib/smartMoney';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };
const candidates = new Set(SMART_MONEY_CANDIDATES.map(({ address }) => address));

async function list(userId: string) {
  const rows = await postgres.prepare(`
    SELECT wallet_address FROM token_monitor.smart_money_follows
    WHERE user_id = ? ORDER BY wallet_address
  `).all(userId) as Array<{ wallet_address: string }>;
  return rows.map(({ wallet_address }) => wallet_address);
}

function reply(body: object, status = 200) {
  return NextResponse.json(body, { status, headers });
}

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) return reply({ error: 'Sign in to follow wallets' }, 401);
  return reply({ addresses: await list(user.id) });
}

export async function PUT(request: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) return reply({ error: 'Sign in to follow wallets' }, 401);

  const body = await request.json().catch(() => null);
  if (body?.expectedUserId !== user.id) return reply({ error: 'Account changed. Sign in again to continue.' }, 409);
  const { addresses, following } = body;
  if (typeof following !== 'boolean' || !Array.isArray(addresses) || addresses.length === 0 ||
      addresses.length > candidates.size || addresses.some((address) => !candidates.has(address))) {
    return reply({ error: 'Choose wallets from the Smart Money directory' }, 400);
  }

  if (following) {
    await postgres.prepare(`
      INSERT INTO token_monitor.smart_money_follows (user_id, wallet_address)
      SELECT ?, wallet_address FROM unnest(?::text[]) AS wallets(wallet_address)
      ON CONFLICT DO NOTHING
    `).run(user.id, Array.from(new Set(addresses)));
  } else {
    await postgres.prepare(`
      DELETE FROM token_monitor.smart_money_follows
      WHERE user_id = ? AND wallet_address = ANY(?::text[])
    `).run(user.id, addresses);
  }
  return reply({ addresses: await list(user.id) });
}
