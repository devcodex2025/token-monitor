import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { localDatabase } from './localDatabase';
import { getAuthUserById } from '../lib/authDb';

const cleanup = await localDatabase();
try {
  Object.assign(process.env, {
    GOOGLE_CLIENT_ID: 'test-client',
    GOOGLE_CLIENT_SECRET: 'test-secret',
    GOOGLE_OAUTH_ORIGIN: 'https://example.org',
    NEXTAUTH_URL: 'https://example.org',
  });
  const { authOptions } = createRequire(import.meta.url)('../lib/auth.ts') as typeof import('../lib/auth');
  assert.ok(authOptions.providers.some(provider => provider.id === 'google'));
  const { signIn, jwt, session } = authOptions.callbacks!;
  assert.ok(signIn && jwt && session);

  async function login(subject: string, email: string) {
    const user = { id: subject, name: 'Example', email, emailVerified: null };
    const account = { provider: 'google', type: 'oauth' as const, providerAccountId: subject };
    assert.equal(await signIn!({ user, account, profile: { sub: subject, email } }), true);
    assert.notEqual(user.id, subject);
    const token = await jwt!({ user, account, token: { sub: subject }, trigger: 'signIn' });
    assert.equal(token.id, user.id);
    const result = await session!({
      session: { user: { id: '', email }, expires: new Date(Date.now() + 60000).toISOString() },
      user, token, newSession: undefined, trigger: 'update',
    });
    assert.ok(result.user && 'id' in result.user);
    assert.equal(result.user.id, user.id);
    const stored = await getAuthUserById(user.id);
    assert.equal(stored?.provider, 'google');
    assert.equal(stored?.providerSubject, subject);
    assert.equal(stored?.email, email);
    return user.id;
  }
  const first = await login('account-a', 'first@example.org');
  assert.equal(await login('account-a', 'changed@example.org'), first);
  assert.notEqual(await login('account-b', 'changed@example.org'), first);
  console.log('Google callback identity, profile updates, JWT and session mapping passed with synthetic profiles');
} finally {
  await cleanup();
}
