import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { encode } from 'next-auth/jwt';
import type { NextRequest as Request } from 'next/server';

Object.assign(globalThis, { AsyncLocalStorage });
const { requestAsyncStorage } = await import('next/dist/client/components/request-async-storage.external.js');
const { RequestAsyncStorageWrapper } = await import('next/dist/server/async-storage/request-async-storage-wrapper.js');

const sessionSecret = 'monitor-session-fixture';
const serverKey = 'server-key-fixture';
const userKey = 'user-key-fixture';
const token = 'So11111111111111111111111111111111111111112';
const userId = 'monitor-fixture-user';

process.env.NEXTAUTH_URL = 'http://localhost';
process.env.NEXTAUTH_SECRET = sessionSecret;
process.env.HELIUS_API_KEY = serverKey;

const require = createRequire(import.meta.url);
const { NextRequest } = require('next/server') as typeof import('next/server');
const { HeliusService } = require('../lib/helius.ts') as typeof import('../lib/helius');
const { postgres } = require('../lib/postgres.ts') as typeof import('../lib/postgres');
const { encodeHeliusApiKey } = require('../lib/heliusKey.ts') as typeof import('../lib/heliusKey');
const { GET } = require('../app/api/stream/route.ts') as typeof import('../app/api/stream/route');
const { POST } = require('../app/api/transactions/route.ts') as typeof import('../app/api/transactions/route');
const session = await encode({ secret: sessionSecret, token: { id: userId } });

test('monitor routes authorize every use of the shared key', async (t) => {
  let grant = false;
  let order: { plan: 'standard' | 'premium'; until: number } | undefined;
  let membershipUnavailable = false;
  let storageCalls = 0;
  const upstreamKeys: string[] = [];

  t.mock.method(postgres, 'prepare', (sql: string) => ({
    async get(id: string, now: number) {
      storageCalls++;
      assert.equal(id, userId);
      if (sql.includes('auth_users')) return { id };
      if (membershipUnavailable) throw new Error('Membership unavailable in fixture');
      if (sql.includes('premium_grants')) return grant ? { allowed: 1 } : undefined;
      assert.match(sql, /tmr_orders[\s\S]*valid_until > \?/);
      return order && order.until > now ? order : undefined;
    },
  }));
  t.mock.method(HeliusService.prototype, 'getTransactionHistoryWithMeta', function (this: InstanceType<typeof HeliusService>) {
    upstreamKeys.push(Reflect.get(this, 'apiKey'));
    return { data: [], headers: {}, fetchedAt: Date.now(), cached: false };
  });

  class FixtureWebSocket {
    static OPEN = 1;
    static CONNECTING = 0;
    readyState = FixtureWebSocket.CONNECTING;
    constructor(url: string) {
      upstreamKeys.push(new URL(url).searchParams.get('api-key') ?? '');
    }
    close() {}
  }

  const previousWebSocket = globalThis.WebSocket;
  globalThis.WebSocket = FixtureWebSocket as unknown as typeof WebSocket;
  t.after(() => { globalThis.WebSocket = previousWebSocket; });

  async function verify({
    status, code, authenticated = false, ownKey = false, expectedKey,
    invalidToken = false, invalidCursor = false, skipStorage = false,
  }: {
    status: number; code?: string; authenticated?: boolean; ownKey?: boolean;
    expectedKey?: string; invalidToken?: boolean; invalidCursor?: boolean; skipStorage?: boolean;
  }) {
    const address = invalidToken ? 'invalid' : token;
    const headers = new Headers({ 'content-type': 'application/json' });
    const cookies = [];
    if (authenticated) cookies.push('next-auth.session-token=' + session);
    if (ownKey) cookies.push('heliusApiKey=' + encodeHeliusApiKey(userKey));
    headers.set('cookie', cookies.join('; '));

    const controller = new AbortController();
    const routes: { handler: (req: Request) => Promise<Response>; request: Request }[] = [
      {
        handler: POST,
        request: new NextRequest('http://localhost/api/transactions', {
          method: 'POST', headers,
          body: JSON.stringify({ tokenAddress: address, before: invalidCursor ? 'invalid' : undefined }),
        }),
      },
    ];
    if (!invalidCursor) {
      routes.push({
        handler: GET,
        request: new NextRequest('http://localhost/api/stream?token=' + address, { headers, signal: controller.signal }),
      });
    }

    const failures: unknown[] = [];
    try {
      for (const [endpoint, { handler, request }] of routes.entries()) {
        try {
          const storageBefore = storageCalls;
          const upstreamBefore = upstreamKeys.length;
          const response = await RequestAsyncStorageWrapper.wrap(requestAsyncStorage, { req: request }, () => handler(request));
          assert.equal(response.status, status, endpoint === 0 ? 'history status' : 'stream status');
          assert.deepEqual(upstreamKeys.slice(upstreamBefore), expectedKey ? [expectedKey] : [], 'upstream key use');
          if (skipStorage) assert.equal(storageCalls, storageBefore);
          if (code) {
            assert.equal(response.headers.get('cache-control'), 'private, no-store');
            const body = await response.json();
            assert.equal(body.code, code);
            if (status === 403) assert.equal(body.upgradePath, '/pricing');
          }
        } catch (error) {
          failures.push(error);
        }
      }
    } finally {
      controller.abort();
    }
    if (failures.length) assert.fail(failures.map(String).join('\n'));
  }

  await t.test('anonymous', () => verify({ status: 401, code: 'MONITOR_SIGN_IN_REQUIRED', skipStorage: true }));
  await t.test('Free', () => verify({ status: 403, code: 'MONITOR_PAID_PLAN_REQUIRED', authenticated: true }));
  await t.test('expired payment', async () => {
    order = { plan: 'premium', until: Date.now() - 1 };
    await verify({ status: 403, code: 'MONITOR_PAID_PLAN_REQUIRED', authenticated: true });
  });
  await t.test('Standard', async () => {
    order = { plan: 'standard', until: Date.now() + 60_000 };
    await verify({ status: 200, authenticated: true, expectedKey: serverKey });
  });
  await t.test('Premium', async () => {
    order = { plan: 'premium', until: Date.now() + 60_000 };
    await verify({ status: 200, authenticated: true, expectedKey: serverKey });
  });
  await t.test('downgrade with the same session', async () => {
    order = undefined;
    await verify({ status: 403, code: 'MONITOR_PAID_PLAN_REQUIRED', authenticated: true });
  });
  await t.test('Premium grant', async () => {
    grant = true;
    try {
      await verify({ status: 200, authenticated: true, expectedKey: serverKey });
    } finally {
      grant = false;
    }
  });
  await t.test('membership lookup failure', async () => {
    membershipUnavailable = true;
    try {
      await verify({ status: 503, code: 'MONITOR_ACCESS_UNAVAILABLE', authenticated: true });
      await verify({ status: 200, authenticated: true, ownKey: true, expectedKey: userKey, skipStorage: true });
    } finally {
      membershipUnavailable = false;
    }
  });
  await t.test('personal keys take precedence for guests and Free users', async () => {
    await verify({ status: 200, ownKey: true, expectedKey: userKey, skipStorage: true });
    await verify({ status: 200, authenticated: true, ownKey: true, expectedKey: userKey, skipStorage: true });
  });
  await t.test('request validation occurs before checking access', async () => {
    await verify({ status: 400, invalidToken: true, skipStorage: true });
    await verify({ status: 400, invalidCursor: true, skipStorage: true });
  });
});
