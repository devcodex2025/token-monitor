import { NextResponse } from 'next/server';
import { updateAuthUserProfileName, type AuthUser } from '@/lib/authDb';
import { membership } from '@/lib/entitlements';
import { getAuthenticatedUser } from '@/lib/getAuthenticatedUser';
import { readRequestJson, RequestJsonError } from '@/lib/requestJson';

export const dynamic = 'force-dynamic';

function json(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

const unauthorized = () => json({ error: 'Authentication required.' }, 401);
const unavailable = () => json({ error: 'Account profile is temporarily unavailable.' }, 503);

function toProfile(user: AuthUser) {
  const { id, provider, email, walletAddress, avatarUrl, displayName, profileName, providerDisplayName } = user;
  return { id, provider, email, walletAddress, avatarUrl, displayName, profileName, providerDisplayName };
}

function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  const site = request.headers.get('sec-fetch-site');
  if (!origin || (site !== null && site !== 'same-origin')) return false;

  const { NEXTAUTH_URL, VERCEL_ENV, VERCEL_URL, VERCEL_BRANCH_URL } = process.env;
  if (VERCEL_ENV === 'preview' && [VERCEL_URL, VERCEL_BRANCH_URL].some(host =>
    host && /^[a-z\d.-]+$/i.test(host) && origin === `https://${host}`,
  )) return true;

  // Next may expose an internal request URL behind the application's reverse proxy.
  const target = NEXTAUTH_URL || (VERCEL_ENV ? '' : request.url);
  if (!URL.canParse(target)) return false;
  const url = new URL(target);
  return (url.protocol === 'http:' || url.protocol === 'https:') && origin === url.origin;
}

function readDisplayName(body: unknown): string | null {
  if (!body || typeof body !== 'object' || Object.keys(body).length !== 1 || !('displayName' in body)) {
    throw new RequestJsonError('Send only the displayName field.', 400);
  }

  const value = body.displayName;
  if (value === null) return null;

  // Keep joiners for scripts and emoji, and reject the remaining control characters.
  const prohibited = /(?![\u200c\u200d])[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u;
  if (typeof value === 'string' && !prohibited.test(value)) {
    const name = value.trim().normalize('NFC');
    if (/[^\p{White_Space}\u200c\u200d]/u.test(name) && [...name].length <= 80) return name;
  }
  throw new RequestJsonError('Display name must contain 1 to 80 characters without controls, or be null.', 400);
}

export async function GET() {
  try {
    const user = await getAuthenticatedUser();
    if (!user) return unauthorized();
    return json({ profile: toProfile(user), membership: await membership(user.id) });
  } catch {
    return unavailable();
  }
}

export async function PATCH(request: Request) {
  if (!isSameOrigin(request)) return json({ error: 'Cross-origin requests are not allowed.' }, 403);

  try {
    const user = await getAuthenticatedUser();
    if (!user) return unauthorized();

    const displayName = readDisplayName(await readRequestJson(request, 1024));
    const updated = await updateAuthUserProfileName(user.id, displayName);
    if (!updated) return unauthorized();
    return json({ profile: toProfile(updated) });
  } catch (error) {
    if (error instanceof RequestJsonError) return json({ error: error.message }, error.status);
    return unavailable();
  }
}
