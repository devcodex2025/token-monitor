import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/getAuthenticatedUser';
import { mergeGuestStockData } from '@/lib/stocksDb';

const COOKIE = 'tm_personal_owner';

export async function mergePersonalGuest(token: string | undefined, userId: string): Promise<void> {
  if (token && /^[a-f0-9]{64}$/.test(token)) await mergeGuestStockData(`guest:${token}`, `user:${userId}`);
}

/** Client-supplied legacy guest IDs are deliberately ignored. */
export async function personalOwner(request: NextRequest) {
  const user = await getAuthenticatedUser();
  const existing = request.cookies.get(COOKIE)?.value;
  const valid = existing && /^[a-f0-9]{64}$/.test(existing);
  if (user) {
    await mergePersonalGuest(existing, user.id);
    return { id: `user:${user.id}`, newCookie: null as string | null };
  }
  const token = valid ? existing : crypto.randomBytes(32).toString('hex');
  return { id: `guest:${token}`, newCookie: valid ? null : token };
}

export function withPersonalCookie(response: NextResponse, token: string | null) {
  response.headers.set('Cache-Control', 'private, no-store');
  if (token) response.cookies.set(COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production',
    path: '/', maxAge: 60 * 60 * 24 * 365,
  });
  return response;
}
