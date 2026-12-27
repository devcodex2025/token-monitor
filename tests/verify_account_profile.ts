import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { encode } from 'next-auth/jwt';
import { getAuthUserById, getAuthUserByProvider, upsertAuthUser } from '../lib/authDb';
import { postgres } from '../lib/postgres';
import { localDatabase } from './localDatabase';
import { withNextRequestContext } from './nextRequestContext';

const require = createRequire(import.meta.url);
const { NextRequest } = require('next/server') as typeof import('next/server');
const origin = 'http://localhost:3100';
const path = '/api/account/profile';
const secret = 'account-profile-local-fixture';
const google = {
  provider: 'google',
  providerSubject: 'fixture-google-subject',
  displayName: 'Google Name',
  email: 'alice@example.test',
  avatarUrl: 'https://example.test/google-avatar',
} as const;
const walletAddress = 'So11111111111111111111111111111111111111112';
const wallet = { provider: 'solana', providerSubject: walletAddress, walletAddress } as const;

test('account profile authorizes isolated updates and retains provider and membership data', async (t) => {
  if (!process.env.TEST_DATABASE_URL) throw new Error('Run with release/local_postgres.py');
  t.after(await localDatabase());
  process.env.NEXTAUTH_URL = origin;
  process.env.NEXTAUTH_SECRET = secret;
  const { GET, PATCH } = require('../app/api/account/profile/route.ts') as typeof import('../app/api/account/profile/route');
  const alice = await upsertAuthUser(google);
  const bob = await upsertAuthUser(wallet);
  const session = (id: string) => encode({ secret, token: { id } });
  const aliceSession = await session(alice.id);
  const bobSession = await session(bob.id);

  function request(method: 'GET' | 'PATCH', token?: string, body?: string, extraHeaders?: Record<string, string>, url = origin + path) {
    const headers = new Headers(method === 'PATCH' ? {
      'content-type': 'application/json',
      origin,
      'sec-fetch-site': 'same-origin',
    } : undefined);
    if (token) headers.set('cookie', `next-auth.session-token=${token}`);
    for (const [key, value] of Object.entries(extraHeaders ?? {})) headers.set(key, value);
    const req = new NextRequest(url, { method, headers, body });
    return withNextRequestContext(req, () => method === 'GET' ? GET() : PATCH(req));
  }

  const get = (token?: string) => request('GET', token);
  const patch = (token: string | undefined, body: unknown, headers?: Record<string, string>) =>
    request('PATCH', token, JSON.stringify(body), headers);

  async function expectStatus(response: Response, status: number) {
    assert.equal(response.status, status);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    return response.json();
  }

  const googleProfile = {
    id: alice.id,
    provider: google.provider,
    email: google.email,
    walletAddress: null,
    avatarUrl: google.avatarUrl,
    displayName: google.displayName,
    profileName: null,
    providerDisplayName: google.displayName,
  };
  const walletProfile = {
    id: bob.id,
    provider: wallet.provider,
    email: null,
    walletAddress,
    avatarUrl: null,
    displayName: null,
    profileName: null,
    providerDisplayName: null,
  };
  const free = { plan: 'free', until: null, source: 'free' };

  await t.test('requires a session for an existing account and reads only that account', async () => {
    await expectStatus(await get(), 401);
    await expectStatus(await patch(undefined, { displayName: 'Guest' }), 401);
    await expectStatus(await get(await session('missing-fixture-id')), 401);
    assert.deepEqual(await expectStatus(await get(aliceSession), 200), { profile: googleProfile, membership: free });
    assert.deepEqual(await expectStatus(await get(bobSession), 200), { profile: walletProfile, membership: free });
    const queried = await request('GET', bobSession, undefined, undefined, `${origin}${path}?id=${alice.id}`);
    assert.deepEqual(await expectStatus(queried, 200), { profile: walletProfile, membership: free });
  });

  await t.test('rejects cross-origin, unbounded, malformed and unsupported writes', async () => {
    const edit = { displayName: 'Changed' };
    await expectStatus(await patch(aliceSession, edit, { origin: 'https://other.example.test' }), 403);
    await expectStatus(await patch(aliceSession, edit, { origin: 'null' }), 403);
    await expectStatus(await patch(aliceSession, edit, { origin: '' }), 403);
    await expectStatus(await patch(aliceSession, edit, { 'sec-fetch-site': 'same-site' }), 403);
    await expectStatus(await patch(aliceSession, edit, { 'sec-fetch-site': 'cross-site' }), 403);
    await expectStatus(await patch(aliceSession, edit, { origin: 'https://other.example.test', 'x-forwarded-host': 'other.example.test' }), 403);
    await expectStatus(await patch(aliceSession, edit, { 'content-type': 'text/plain' }), 415);
    await expectStatus(await request('PATCH', aliceSession, '{'), 400);
    await expectStatus(await patch(aliceSession, { displayName: 'a'.repeat(2000) }), 413);
    for (const body of [
      null, [], {}, { displayName: true }, { displayName: '   ' }, { displayName: 'a'.repeat(81) },
      { displayName: '\u200d' }, { displayName: '\u200c\u200d' }, { displayName: ' \u200d\u2002\u200c ' },
      { displayName: '😀'.repeat(81) }, { displayName: '\tChanged' }, { displayName: 'A\u202eB' },
      { displayName: '\ud800' }, { displayName: 'Changed', id: bob.id }, { displayName: 'Changed', userId: bob.id },
      { displayName: 'Changed', provider: 'solana' }, { displayName: 'Changed', providerSubject: 'other' },
      { displayName: 'Changed', email: 'other@example.test' }, { displayName: 'Changed', walletAddress },
      { displayName: 'Changed', avatarUrl: 'https://example.test/other' }, { displayName: 'Changed', plan: 'premium' },
      { profileName: 'Changed' }, { displayName: 'Changed', anything: true },
    ]) {
      await expectStatus(await patch(aliceSession, body), 400);
    }
    assert.deepEqual(await expectStatus(await get(aliceSession), 200), { profile: googleProfile, membership: free });
    assert.deepEqual(await expectStatus(await get(bobSession), 200), { profile: walletProfile, membership: free });
  });

  await t.test('accepts only configured Vercel aliases in a preview deployment', async (subtest) => {
    const previewEnv = {
      VERCEL_ENV: 'preview',
      VERCEL_URL: 'account-demo-preview.vercel.app',
      VERCEL_BRANCH_URL: 'account-demo-git-preview.vercel.app',
    };
    const previous = Object.entries(previewEnv).map(([key]) => [key, process.env[key]] as const);
    subtest.after(() => {
      for (const [key, value] of previous) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    });
    Object.assign(process.env, previewEnv);

    for (const host of [previewEnv.VERCEL_URL, previewEnv.VERCEL_BRANCH_URL]) {
      const previewOrigin = `https://${host}`;
      const saved = await request('PATCH', aliceSession, JSON.stringify({ displayName: null }), {
        origin: previewOrigin,
      }, `${previewOrigin}${path}`);
      assert.deepEqual(await expectStatus(saved, 200), { profile: googleProfile });
    }

    const unconfiguredHost = 'unconfigured-preview.vercel.app';
    const unconfiguredOrigin = `https://${unconfiguredHost}`;
    await expectStatus(await request('PATCH', aliceSession, JSON.stringify({ displayName: 'Changed' }), {
      origin: unconfiguredOrigin,
      host: unconfiguredHost,
      'x-forwarded-host': unconfiguredHost,
    }, `${unconfiguredOrigin}${path}`), 403);

    process.env.VERCEL_ENV = 'production';
    await expectStatus(await patch(aliceSession, { displayName: 'Changed' }, {
      origin: `https://${previewEnv.VERCEL_URL}`,
    }), 403);
  });

  await t.test('persists independent overrides across refreshed providers and resets to the latest name', async () => {
    const displayName = 'Café 👩‍💻';
    const updatedGoogle = { ...googleProfile, displayName, profileName: displayName };
    const saved = await request('PATCH', aliceSession, JSON.stringify({ displayName: '  Cafe\u0301 👩‍💻  ' }), {
      host: 'localhost:3100',
    }, `http://internal:3100${path}`);
    assert.deepEqual(await expectStatus(saved, 200), { profile: updatedGoogle });
    assert.deepEqual(await expectStatus(await get(aliceSession), 200), { profile: updatedGoogle, membership: free });
    const freshGoogle = { displayName: 'Updated Google Name', email: 'new@example.test', avatarUrl: 'https://example.test/new' };
    const relogin = await upsertAuthUser({ ...google, ...freshGoogle });
    assert.equal(relogin.id, alice.id);
    assert.equal(relogin.displayName, displayName);
    assert.equal((await getAuthUserById(alice.id))?.displayName, displayName);
    assert.equal((await getAuthUserByProvider('google', google.providerSubject))?.displayName, displayName);
    const afterGoogleRefresh = {
      ...updatedGoogle, providerDisplayName: freshGoogle.displayName, email: freshGoogle.email, avatarUrl: freshGoogle.avatarUrl,
    };
    assert.deepEqual(await expectStatus(await get(await session(relogin.id)), 200), { profile: afterGoogleRefresh, membership: free });

    const updatedWallet = { ...walletProfile, displayName: '😀'.repeat(80), profileName: '😀'.repeat(80) };
    assert.deepEqual(await expectStatus(await patch(bobSession, { displayName: updatedWallet.profileName }), 200), { profile: updatedWallet });
    const walletRelogin = await upsertAuthUser(wallet);
    assert.equal(walletRelogin.id, bob.id);
    assert.deepEqual(await expectStatus(await get(await session(walletRelogin.id)), 200), { profile: updatedWallet, membership: free });
    assert.deepEqual(await expectStatus(await get(aliceSession), 200), { profile: afterGoogleRefresh, membership: free });

    const resetGoogle = { ...afterGoogleRefresh, displayName: freshGoogle.displayName, profileName: null };
    assert.deepEqual(await expectStatus(await patch(aliceSession, { displayName: null }), 200), { profile: resetGoogle });
    assert.deepEqual(await expectStatus(await get(aliceSession), 200), { profile: resetGoogle, membership: free });
    assert.deepEqual(await expectStatus(await patch(bobSession, { displayName: null }), 200), { profile: walletProfile });
  });

  await t.test('reads server membership through upgrade, expiry and downgrade', async () => {
    const standardUntil = Date.now() + 120_000;
    const premiumUntil = standardUntil - 60_000;
    const insertOrder = postgres.prepare(`
      INSERT INTO token_monitor.tmr_orders (reference, user_id, plan, payer, destination, units, created_at, signature, valid_until)
      VALUES (?, ?, ?, 'payer', 'destination', '1', 0, ?, ?)
    `);
    await insertOrder.run('profile-standard', alice.id, 'standard', 'fixture-standard', standardUntil);
    assert.deepEqual((await expectStatus(await get(aliceSession), 200)).membership, { plan: 'standard', until: standardUntil, source: 'payment' });
    await insertOrder.run('profile-premium', alice.id, 'premium', 'fixture-premium', premiumUntil);
    assert.deepEqual((await expectStatus(await get(aliceSession), 200)).membership, { plan: 'premium', until: premiumUntil, source: 'payment' });
    await expectStatus(await patch(aliceSession, { displayName: 'Paid account name' }), 200);
    assert.deepEqual((await expectStatus(await get(await session(alice.id)), 200)).membership, { plan: 'premium', until: premiumUntil, source: 'payment' });
    assert.deepEqual((await expectStatus(await get(bobSession), 200)).membership, free);
    const expire = postgres.prepare('UPDATE token_monitor.tmr_orders SET valid_until = 1 WHERE reference = ?');
    await expire.run('profile-premium');
    assert.deepEqual((await expectStatus(await get(aliceSession), 200)).membership, { plan: 'standard', until: standardUntil, source: 'payment' });
    await expire.run('profile-standard');
    assert.deepEqual((await expectStatus(await get(aliceSession), 200)).membership, free);
    await postgres.prepare('INSERT INTO token_monitor.premium_grants VALUES (?, ?, ?)').run(bob.id, Date.now(), 'Profile fixture grant');
    assert.deepEqual((await expectStatus(await get(bobSession), 200)).membership, { plan: 'premium', until: null, source: 'grant' });
  });

  await t.test('returns a private generic error on storage failure', async (subtest) => {
    await postgres.prepare('ALTER TABLE token_monitor.auth_users RENAME COLUMN profile_name TO unavailable_profile_name').run();
    subtest.after(async () => {
      await postgres.prepare('ALTER TABLE token_monitor.auth_users RENAME COLUMN unavailable_profile_name TO profile_name').run();
    });
    for (const response of [await get(aliceSession), await patch(aliceSession, { displayName: 'Changed' })]) {
      assert.deepEqual(await expectStatus(response, 503), { error: 'Account profile is temporarily unavailable.' });
    }
  });
});
