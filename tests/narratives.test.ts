import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PublicKey } from '@solana/web3.js';
import { selectMembers, narrativeActivity } from '../lib/narratives';

const registry = Array.from({ length: 8 }, (_, i) => ({
  id: String(i), platforms: { solana: new PublicKey(new Uint8Array(32).fill(i + 1)).toBase58() },
}));
const batch = (ids: string[]) => ({
  id: 'category', title: 'Category', fetchedAt: 1,
  leaders: ids.map(id => ({ id, symbol: 'same', name: 'Coin ' + id })),
});
const group = selectMembers(registry, [batch(['1', '2']), batch(['2', '3'])]);

test('membership joins by coin id, rejects invalid addresses and caps each sample', () => {
  const rows = selectMembers([...registry, { id: 'bad', platforms: { solana: 'wrong' } }], [
    batch(['bad', 'missing', '0', '0', ...registry.map(r => r.id)]),
  ]);
  assert.equal(rows[0].members.length, 6);
  assert.equal(rows[0].members[0].mint, registry[0].platforms.solana);
  assert.equal(rows[0].members[5].mint, registry[5].platforms.solana);
});
test('overlap counts a mint once globally, once per matching theme', () => {
  const report = narrativeActivity(group, [{
    id: 'x', type: 'token', attributes: { address: registry[2].platforms.solana, volume_usd: { h24: '25' } },
  }]);
  assert.deepEqual([report.unique, report.shared, report.covered], [3, 1, 1]);
  for (const row of report.rows) {
    assert.equal(row.members[0].shared, true);
    assert.deepEqual(row.volume, { value: 25, count: 1 });
    assert.deepEqual(row.reserve, { value: null, count: 0 });
  }
});
test('zero activity is measured, invalid or missing values stay unknown', () => {
  const report = narrativeActivity(group, [{
    id: 'y', type: 'token', attributes: { address: registry[1].platforms.solana, total_reserve_in_usd: '-1', volume_usd: { h24: 0 } },
  }]);
  assert.equal(report.rows[0].volume.value, 0);
  assert.equal(report.rows[0].reserve.value, null);
  assert.equal(report.rows[1].volume.value, null);
  assert.equal(narrativeActivity([], []).unique, 0);
});
