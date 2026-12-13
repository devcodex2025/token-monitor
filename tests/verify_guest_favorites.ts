import assert from 'node:assert/strict';
import { STORAGE_KEY, syncGuestFavorites } from '../lib/guestFavorites';

const storage = new Map<string,string>();
Object.defineProperty(globalThis, 'localStorage', {configurable:true,value:{
  getItem: (key:string) => storage.get(key) ?? null,
  removeItem: (key:string) => storage.delete(key),
}});
const favorite = (i: number) => ({ assetId: String(i), note: 'test', addedAt: new Date().toISOString() });
const source = JSON.stringify(Array.from({length: 501}, (_,i) => favorite(i)));
storage.set(STORAGE_KEY, source);
const requests: number[] = [];
const signal = new AbortController().signal;
const original = globalThis.fetch;
try {
  globalThis.fetch = async (_, init) => {
    const body = JSON.parse(String(init?.body));
    assert.equal(body.expectedUserId, 'user');
    requests.push(body.items.length);
    return new Response('{}', {status: requests.length === 2 ? 503 : 200});
  };
  await assert.rejects(syncGuestFavorites('user', signal), /Unable to sync/);
  assert.deepEqual(requests, [500,1]);
  assert.equal(storage.get(STORAGE_KEY), source);
  assert.equal(await syncGuestFavorites('user',signal), true);
  assert.deepEqual(requests, [500,1,500,1]);
  assert.equal(storage.has(STORAGE_KEY),false);
  storage.set(STORAGE_KEY,source);
  const edited = JSON.stringify([favorite(502)]);
  globalThis.fetch = async () => {
    storage.set(STORAGE_KEY,edited);
    return new Response('{}');
  };
  await syncGuestFavorites('user',signal);
  assert.equal(storage.get(STORAGE_KEY),edited);
  console.log('Guest import batching, account binding, partial failure retry and concurrent edit checks passed');
} finally {
  globalThis.fetch = original;
  Reflect.deleteProperty(globalThis,'localStorage');
}
