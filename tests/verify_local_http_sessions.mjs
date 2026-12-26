import { createServer } from 'node:http';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import next from 'next';
import nextConfig from '../next.config.mjs';
import { localDatabase } from './localDatabase';

if (!process.env.TEST_DATABASE_URL) throw new Error('Run with the disposable PostgreSQL fixture');

const cleanup = await localDatabase();
const server = createServer();
let app;
const previousFetch = globalThis.fetch;

try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;
  Object.assign(process.env, { NEXTAUTH_URL: origin, NEXTAUTH_SECRET: randomUUID(), TEST_BASE_URL: origin });
  delete process.env.TEST_LIVE_QUOTES;
  for (const name of ['marketWarmup', 'priceAlert', 'demoPortfolioOrder', 'signal']) {
    globalThis[`__${name}WorkerStarted`] = true;
  }
  globalThis.fetch = (input, init) => {
    const url = new URL(input.url ?? input);
    if (url.origin !== origin) throw new Error(`Unexpected external request to ${url.hostname}`);
    return previousFetch(input, init);
  };

  app = next({
    dev: false, hostname: '127.0.0.1', port,
    conf: { ...nextConfig, experimental: { ...nextConfig.experimental, isrFlushToDisk: false } },
  });
  await app.prepare();
  server.on('request', app.getRequestHandler());
  await import('./verify_http_sessions.ts');
} finally {
  globalThis.fetch = previousFetch;
  await new Promise(resolve => server.close(resolve));
  try {
    await app?.close();
  } finally {
    await cleanup();
  }
}
