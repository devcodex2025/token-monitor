import assert from 'node:assert/strict';
import { test } from 'node:test';
import axios from 'axios';
import { clearCoinGeckoCache, fetchSolanaNewPools } from '../lib/coingecko';
import { poolSample } from '../lib/launchpadSample';
import { emptyFilters, filterLaunchGroups, pageRange, sortedPools } from '../lib/launchpadFilters';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Graduation } from '../app/analytics/launchpads/Graduation';
import { dexLogo, launchGroups, observedPools } from '../lib/launchpads';
import type { CgPoolResource, CgTokenResource } from '../types/coingecko';

const mint = 'So11111111111111111111111111111111111111112';

test('graduation distinguishes measured, completed, pending and unknown curves', () => {
  const render = (completed: boolean | null, graduation: number | null) =>
    renderToStaticMarkup(createElement(Graduation, { name: 'AAA / SOL', completed, graduation }));
  for (const percent of [0, 0.05, 46.78, 100]) {
    const html = render(false, percent);
    assert.ok(html.includes('aria-valuenow="' + percent + '"'));
    assert.ok(html.includes('width:' + percent + '%'));
    assert.ok(html.includes(percent.toFixed(2) + '%'));
    assert.doesNotMatch(html, /Graduated/);
  }
  assert.match(render(true, 34), /aria-valuenow="100" aria-valuetext="Graduated"/);
  assert.match(render(false, null), /role="progressbar".*In progress/);
  assert.doesNotMatch(render(false, null), /aria-valuenow/);
  assert.doesNotMatch(render(null, null), /progressbar/);
  assert.match(render(null, null), /N\/A/);
});
function pool(address: string, dex: string, h24: string | null = null): CgPoolResource {
  return {
    id: address, type: 'pool', attributes: { address, name: 'pump-fun', volume_usd: { h24 } },
    relationships: {
      dex: { data: { id: dex, type: 'dex' } },
      base_token: { data: { id: 'solana_' + mint, type: 'token' } },
    },
  };
}
const token = (value: number | null): CgTokenResource => ({
  id: mint, type: 'token', attributes: { address: mint,
    launchpad_details: { completed: false, graduation_percentage: value } },
});

test('pool images follow mint addresses independently of graduation eligibility', () => {
  const sample = pool('a', 'pumpswap');
  const address = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
  sample.relationships!.quote_token = sample.relationships!.base_token;
  sample.relationships!.base_token = { data: { id: 'solana_' + address, type: 'token' } };
  const included = token(75);
  included.attributes.address = address;
  included.attributes.image_url = 'https://example.org/coin.png';
  const [row] = launchGroups(observedPools([sample]), [], [included])[0].rows;
  assert.equal(row.baseImage, included.attributes.image_url);
  assert.equal(row.quoteImage, '/logos/solana-logomark.png');
  assert.equal(row.graduation, null);
  included.attributes.image_url = 'http://example.org/coin.png';
  assert.equal(launchGroups(observedPools([sample]), [], [included])[0].rows[0].baseImage, undefined);
  assert.equal(dexLogo('pumpswap'), '/logos/pumpfun-logo.svg');
  assert.equal(dexLogo('meteora-dbc'), '/logos/meteora-logo.svg');
  assert.equal(dexLogo('raydium-clmm'), '/logos/raydium-logo.png');
  assert.equal(dexLogo('unknown'), undefined);
});

test('known curve venues use exact IDs and exclude AMMs and pool names', () => {
  const pools = observedPools([pool('1', 'pumpswap'), pool('2', 'pump-fun-v2'), pool('3', 'meteora-dbc'), pool('4', 'pump-fun')]);
  const groups = launchGroups(pools, [token(30)]);
  assert.deepEqual(groups.map(g => g.venue), ['PumpSwap', 'Meteora DBC', 'Pump.fun', 'Unclassified']);
  assert.equal(groups[3].rows.length, 1);
  assert.equal(groups[0].rows[0].graduation, null);
  assert.equal(groups[2].rows[0].graduation, 30);
});
test('Raydium LaunchLab is distinct from trading pools even for the same mint', () => {
  const ids = ['raydium-launchlab', 'raydium', 'raydium-clmm', 'pumpswap', 'orca', 'meteora', 'meteora-damm-v2', 'meteora-dlmm-pro'];
  const groups = launchGroups(observedPools(ids.map(id => pool(id, id))), [token(25)]);
  assert.equal(groups.length, ids.length);
  assert.equal(groups[0].category, 'Launchpads');
  assert.equal(groups[0].rows[0].graduation, 25);
  assert.ok(groups.slice(1).every(g => g.category === 'DEXs' && g.rows[0].graduation === null));
});
test('deduplicates pool addresses, excludes missing volume and preserves zero', () => {
  const [group] = launchGroups(observedPools([pool('1', 'pump-fun', '0'), pool('1', 'pump-fun', '99'),
    pool('2', 'pump-fun', '5'), pool('3', 'pump-fun', '-7'), pool('4', 'pump-fun', '')]), []);
  assert.equal(group.measured, 2);
  assert.equal(group.volume, 5);
  assert.equal(group.rows.length, 4);
  assert.equal(group.rows[0].address, '2');
  assert.equal(group.rows[0].completed, null);
  assert.equal(launchGroups(observedPools([pool('a', 'pump-fun')]), [])[0].volume, null);
});
test('unknown and invalid progress never turn into a percentage', () => {
  const pools = observedPools([pool('p', 'pump-fun')]);
  for (const v of [null, 101, -1, Infinity]) assert.equal(launchGroups(pools, [token(v)])[0].rows[0].graduation, null);
  assert.equal(launchGroups(pools, [token(0)])[0].rows[0].graduation, 0);
  assert.deepEqual(launchGroups([], []), []);
});
test('filters combine inclusive USD and age limits, excluding missing measurements and future dates', () => {
  const now = Date.UTC(2026, 11, 31);
  const sample = [
    pool('match', 'raydium', '200'), pool('old', 'raydium', '300'),
    pool('missing', 'raydium'), pool('future', 'orca', '0'), pool('curve', 'pump-fun', '90'),
  ];
  for (const [i, hours] of [1, 2, null, -1, 0].entries()) {
    if (hours === null) continue;
    sample[i].attributes.pool_created_at = new Date(now - hours * 3600000).toISOString();
    sample[i].attributes.reserve_in_usd = '100';
  }
  const groups = launchGroups(observedPools(sample), []);
  const filter = (f: Partial<typeof emptyFilters>) => filterLaunchGroups(groups, { ...emptyFilters, ...f }, now);
  const [match] = filter({ venue: 'Raydium', liquidity: '100', volume: '200', age: '1' });
  assert.deepEqual(match.rows.map(row => row.address), ['match']);
  assert.equal(match.volume, 200);
  assert.equal(match.measured, 1);
  assert.equal(filter({ venue: 'DEXs', age: '1' }).length, 1);
  assert.equal(filter({ venue: 'Launchpads' })[0].venue, 'Pump.fun');
  assert.equal(filter({ liquidity: '100.01' }).length, 0);
  assert.equal(filter({ volume: '0' })[0].rows.length, 2);
  assert.equal(filter({ venue: 'Orca', volume: '0' })[0].volume, 0);
  assert.equal(filter({})[0].rows.length, 3);
});
test('a missing or non-Solana mint does not inherit another token’s progress', () => {
  const sample = pool('p', 'pump-fun');
  sample.relationships!.base_token!.data!.id = 'eth_' + mint;
  const [row] = launchGroups(observedPools([sample]), [token(45)])[0].rows;
  assert.equal(row.mint, null);
  assert.equal(row.graduation, null);
});

test('samples cap at 500 launches or 200 trading pools, include dedicated venues and keep successful pages on failure', async () => {
  const original = axios.get;
  const calls: string[] = [];
  let concurrent = 0;
  let peak = 0;
  axios.get = (async (input: string) => {
    const url = new URL(input);
    const key = url.pathname + '/' + url.searchParams.get('page');
    calls.push(key);
    peak = Math.max(peak, ++concurrent);
    await Promise.resolve();
    concurrent--;
    if (key.endsWith('/trending_pools/3')) throw new Error('offline');
    const dex = key.match(/dexes\/([^/]+)/)?.[1] ?? 'orca';
    const data = Array.from({ length: 20 }, (_, i) => {
      const row = pool(key + '-' + i, dex);
      delete row.relationships!.base_token;
      return row;
    });
    return { data: { data } };
  }) as typeof axios.get;
  try {
    clearCoinGeckoCache();
    const combined = await poolSample('both', 'liquidity');
    assert.equal(combined.total, 200);
    assert.ok(peak <= 4);
    for (const venue of ['Raydium', 'Raydium CLMM', 'PumpSwap', 'Meteora', 'Orca']) {
      assert.ok(combined.groups.some(g => g.venue === venue));
    }
    assert.ok(calls.some(key => key.endsWith('/dexes/orca/pools/1')));
    assert.ok(combined.groups.every(g => g.category === 'DEXs'));
    assert.ok(!calls.some(key => key.includes('/pump-fun/')));
    const launches = await poolSample('both', 'launchpads');
    assert.equal(launches.total, 500);
    assert.equal(new Set(launches.groups.flatMap(g => g.rows.map(r => r.address))).size, 500);
    assert.ok(calls.some(key => key.endsWith('/dexes/pump-fun/pools/9')));
    assert.equal(launches.groups.length, 3);
    assert.ok(launches.groups.every(g => g.rows.length >= 166));
    assert.ok(launches.groups.every(g => g.category === 'Launchpads'));
    assert.equal((await poolSample('new', 'launchpads')).total, 0);
    const trending = await poolSample('trending', 'liquidity');
    assert.equal(trending.total, 180);
    assert.equal(trending.coverage[0].loaded, 9);
    assert.ok(trending.groups.every(g => g.rows.every(r => r.address.includes('trending_pools'))));
    assert.equal((await poolSample('new', 'liquidity')).total, 200);
  } finally {
    axios.get = original;
    clearCoinGeckoCache();
  }
});

test('minute checks await fresh pages, share requests and retain timestamps on a provider outage', async () => {
  const original = axios.get;
  const clock = Date.now;
  let now = clock();
  let calls = 0;
  const read = () => fetchSolanaNewPools(1, 'launchpads');
  try {
    clearCoinGeckoCache();
    Date.now = () => now;
    axios.get = (async () => {
      if (++calls > 2) throw new Error('offline');
      return { data: { data: [pool(String(calls), 'raydium')] } };
    }) as typeof axios.get;
    const first = await read();
    now += 20_000;
    assert.equal((await read()).fetchedAt, first.fetchedAt);
    now += 40_000;
    assert.equal((await fetchSolanaNewPools()).fetchedAt, first.fetchedAt);
    const [a, b] = await Promise.all([read(), read()]);
    assert.equal(calls, 2);
    assert.equal(a.fetchedAt, now);
    assert.equal(b.data[0].id, '2');
    now += 60_000;
    assert.equal((await read()).fetchedAt, a.fetchedAt);
    now += 31 * 60_000;
    await assert.rejects(read(), /offline/);
  } finally {
    axios.get = original;
    Date.now = clock;
    clearCoinGeckoCache();
  }
});

test('sorting spans all venues, handles completed curves, nulls, ties and zero values', () => {
  const rows = launchGroups(observedPools([
    pool('b', 'pump-fun', '0'), pool('a', 'meteora-dbc', '10'), pool('c', 'raydium-launchlab'),
  ]), []).flatMap(g => g.rows);
  rows[0].completed = true;
  rows[1].graduation = 86;
  rows[1].reserve = 5;
  const order = (key: Parameters<typeof sortedPools>[1], asc = false) =>
    sortedPools(rows, key, asc).map(row => row.address).join('');
  assert.equal(order('volume'), 'abc');
  assert.equal(order('volume', true), 'bac');
  assert.equal(order('name'), 'abc');
  assert.equal(order('graduation'), 'bac');
  assert.equal(order('graduation', true), 'abc');
  assert.equal(order('turnover'), 'abc');
  assert.equal(order('venue', true), 'abc');
  assert.equal(rows[0].address, 'b');
});

test('pagination covers every result once and clamps to the last available page on refresh', () => {
  for (const size of [10, 25, 50, 100]) {
    const all = Array.from({ length: 500 }, (_, i) => i);
    const seen = [];
    for (let i = 1; i <= 500 / size; i++) {
      const { start, end } = pageRange(all.length, i, size);
      seen.push(...all.slice(start, end));
    }
    assert.deepEqual(seen, all);
  }
  assert.deepEqual(pageRange(51, 20, 25), { page: 3, pages: 3, start: 50, end: 51 });
  assert.deepEqual(pageRange(0, 2, 25), { page: 1, pages: 1, start: 0, end: 0 });
});
