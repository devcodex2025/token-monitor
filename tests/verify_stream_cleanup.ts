import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test, type TestContext } from 'node:test';

const require = createRequire(import.meta.url);
const { NextRequest } = require('next/server') as typeof import('next/server');
const { GET } = require('../app/api/stream/route.ts') as typeof import('../app/api/stream/route');
const { encodeHeliusApiKey } = require('../lib/heliusKey.ts') as typeof import('../lib/heliusKey');

function fixture(t: TestContext, onConstruct?: (abort: AbortController) => void) {
  const abort = new AbortController();
  const request = new NextRequest(
    'http://localhost/api/stream?token=So11111111111111111111111111111111111111112',
    { signal: abort.signal, headers: { cookie: 'heliusApiKey=' + encodeHeliusApiKey('fixture-key') } },
  );
  const listeners = t.mock.method(request.signal, 'addEventListener');
  const removed = t.mock.method(request.signal, 'removeEventListener');
  const schedule = globalThis.setInterval;
  const timers: NodeJS.Timeout[] = [];
  t.mock.method(globalThis, 'setInterval', (callback: () => void, delay: number) => {
    const timer = schedule(callback, delay);
    timers.push(timer);
    return timer;
  });
  const cleared = t.mock.method(globalThis, 'clearInterval');

  const sockets: FixtureWebSocket[] = [];
  class FixtureWebSocket {
    static CONNECTING = 0;
    static OPEN = 1;
    readyState = FixtureWebSocket.CONNECTING;
    sent: string[] = [];
    closeCount = 0;
    onopen: (() => void) | null = null;
    onmessage: ((event: { readonly data: string }) => void | Promise<void>) | null = null;
    onerror: (() => void) | null = null;
    onclose: (() => void) | null = null;

    constructor() {
      sockets.push(this);
      onConstruct?.(abort);
    }

    send(message: string) {
      this.sent.push(message);
    }

    close() {
      this.closeCount++;
      this.readyState = 3;
      this.onclose?.();
    }
  }

  const previousWebSocket = globalThis.WebSocket;
  globalThis.WebSocket = FixtureWebSocket as unknown as typeof WebSocket;
  t.after(() => {
    for (const timer of timers) clearInterval(timer);
    abort.abort();
    globalThis.WebSocket = previousWebSocket;
  });

  function assertCleaned() {
    assert.deepEqual(sockets.map(socket => socket.closeCount), [1]);
    assert.deepEqual(cleared.mock.calls.map(call => call.arguments[0]), timers);
    const added = listeners.mock.calls.map(call => call.arguments.slice(0, 2));
    assert.equal(added.length, 1);
    assert.equal(added[0][0], 'abort');
    assert.deepEqual(removed.mock.calls.map(call => call.arguments.slice(0, 2)), added);
  }

  return { abort, request, sockets, timers, assertCleaned };
}

test('an already-aborted request starts neither upstream nor heartbeat', async t => {
  const { abort, request, sockets, timers } = fixture(t);
  abort.abort();
  const response = await GET(request);
  assert.equal(sockets.length, 0);
  assert.equal(timers.length, 0);
  assert.equal(await response.text(), '');
});

test('an abort during WebSocket construction closes the returned socket', async t => {
  const { request, assertCleaned } = fixture(t, abort => abort.abort());
  const response = await GET(request);
  assertCleaned();
  assert.match(await response.text(), /"type":"connecting"/);
});

test('reader cancellation releases the socket and heartbeat and ignores captured callbacks', async t => {
  const { abort, request, sockets, assertCleaned } = fixture(t);
  const response = await GET(request);
  const reader = response.body!.getReader();
  assert.match(new TextDecoder().decode((await reader.read()).value), /"type":"connecting"/);

  const [socket] = sockets;
  socket.readyState = 1;
  socket.onopen!();
  assert.match(socket.sent[0], /transactionSubscribe/);
  const { onopen, onmessage, onerror, onclose } = socket;
  await reader.cancel();
  assertCleaned();

  let reads = 0;
  const lateMessage = { get data() { reads++; return '{"id":1,"result":42}'; } };
  onopen!();
  await onmessage!(lateMessage);
  onerror!();
  onclose!();
  abort.abort();
  assert.equal(reads, 0);
  assert.equal(socket.sent.length, 1);
  assertCleaned();
});

test('request abort closes an active stream once', async t => {
  const { abort, request, assertCleaned } = fixture(t);
  const response = await GET(request);
  abort.abort();
  assertCleaned();
  assert.match(await response.text(), /"type":"connecting"/);
});

test('provider errors send a terminal event and release resources', async t => {
  const { request, sockets, assertCleaned } = fixture(t);
  const response = await GET(request);
  sockets[0].onerror!();
  assertCleaned();
  assert.match(await response.text(), /Helius WebSocket unavailable/);
});

test('body cancellation cleans up a socket that is still connecting', async t => {
  const { request, assertCleaned } = fixture(t);
  const response = await GET(request);
  await response.body!.cancel();
  assertCleaned();
});
