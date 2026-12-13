import { PlanLimit } from '@/lib/entitlements';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/getAuthenticatedUser';
import { listFavorites, mergeFavorites, removeFavorite, type FavoriteItem } from '@/lib/authDb';

export const dynamic = 'force-dynamic';
const unauthorized = () => NextResponse.json({ error: 'Authentication required' }, { status: 401 });

function validateItems(value: unknown): FavoriteItem[] | null {
  if (!Array.isArray(value) || value.length > 500) return null;
  const result: FavoriteItem[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') return null;
    const { assetId, note, addedAt } = entry as Record<string, unknown>;
    if (typeof assetId !== 'string' || !assetId.trim() || assetId.trim().length > 128 ||
        typeof note !== 'string' || note.length > 500 || typeof addedAt !== 'string' ||
        !Number.isFinite(Date.parse(addedAt))) return null;
    result.push({ assetId: assetId.trim(), note: note.trim(), addedAt: new Date(addedAt).toISOString() });
  }
  return result;
}

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorized();
  return NextResponse.json({ items: await listFavorites(user.id) }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(request: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorized();
  const body = await request.json().catch(() => null);
  if (body?.expectedUserId !== undefined && body.expectedUserId !== user.id) {
    return NextResponse.json({ error: 'Account changed. Retry the import.' }, { status: 409 });
  }
  const items = validateItems(body?.items);
  if (!items) return NextResponse.json({ error: 'Expected up to 500 valid favorites' }, { status: 400 });
  try { await mergeFavorites(user.id, items); }
  catch (error) {
    if (error instanceof PlanLimit) return NextResponse.json({error:error.message}, {status:409});
    throw error;
  }
  return NextResponse.json({ items: await listFavorites(user.id) }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function DELETE(request: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorized();
  const body = await request.json().catch(() => null);
  const assetId = typeof body?.assetId === 'string' ? body.assetId.trim() : '';
  if (!assetId || assetId.length > 128) return NextResponse.json({ error: 'Invalid asset ID' }, { status: 400 });
  return NextResponse.json({ removed: await removeFavorite(user.id, assetId), items: await listFavorites(user.id) }, { headers: { 'Cache-Control': 'private, no-store' } });
}
