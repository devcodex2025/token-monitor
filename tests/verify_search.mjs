import assert from 'node:assert/strict';

const host = process.env.TEST_PUBLIC_ORIGIN || 'http://127.0.0.1:3040';
const origin = 'https://token-monitor-2.vercel.app';
async function get(path, expected = 200) {
  const response = await fetch(host + path, { redirect: 'manual', signal: AbortSignal.timeout(30000) });
  assert.equal(response.status, expected, path + ' status ' + response.status);
  if (expected === 200) assert.doesNotMatch(response.headers.get('x-robots-tag') || '', /noindex/i, path);
  return response;
}
const robots = await (await get('/robots.txt')).text();
assert(robots.includes('Sitemap: ' + origin + '/sitemap.xml'));
assert(!/^Disallow:\s*\/$/m.test(robots));
const xml = await (await get('/sitemap.xml')).text();
const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const paths = new Set(urls.map((url) => new URL(url).pathname));
assert.equal(paths.size, urls.length);
for (const path of ['/', '/early-radar', '/guides', '/guides/buying-pressure', '/monitor', '/stocks'])
  assert(paths.has(path), path);
const titles = new Set(),
  descriptions = new Set(),
  links = new Map();
const contextualTargets = new Set();
for (const url of urls) {
  const { pathname } = new URL(url);
  assert.equal(origin + pathname, url);
  const html = await (await get(pathname)).text();
  assert.equal(html.match(/<h1[ >]/g)?.length, 1, pathname + ' h1');
  assert.equal(html.match(/rel="canonical"/g)?.length, 1, pathname);
  assert.equal(new URL(html.match(/rel="canonical" href="([^"]+)"/)?.[1]).href, url, pathname);
  assert(!html.includes('noindex'), pathname);
  assert.equal(new URL(html.match(/property="og:url" content="([^"]+)"/)?.[1]).href, url, pathname);
  assert(html.includes('name="twitter:card" content="summary_large_image"'), pathname);
  const title = html.match(/<title>([^<]+)<\/title>/)?.[1];
  const desc = html.match(/name="description" content="([^"]+)"/)?.[1];
  assert(title && !titles.has(title) && desc && !descriptions.has(desc), pathname);
  titles.add(title);
  descriptions.add(desc);
  const json = html.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)?.[1];
  assert(json && JSON.parse(json)['@graph'].some((entry) => entry.url === url), pathname);
  const related = html.match(/<section class="related-links"[^>]*>(.*?)<\/section>/s)?.[1];
  assert(related, pathname + ' related links missing');
  const destinations = [...related.matchAll(/<a href="([^"]+)">([^<]+)/g)];
  assert.equal(new Set(destinations.map(([, href]) => href)).size, 3, pathname);
  for (const [, href, text] of destinations) {
    assert.notEqual(href, pathname);
    assert(paths.has(href) || ['/stocks/analytics', '/stocks/issuers'].includes(href), href);
    assert(text.trim().split(/\s+/).length >= 2, text);
    contextualTargets.add(href);
  }
  if (pathname === '/') {
    assert.match(html, /href="\/analytics">Token analytics/);
    assert.match(html, /href="\/stocks\/analytics">Stock analytics/);
  }
  links.set(
    pathname,
    [...html.matchAll(/<a\b[^>]*\bhref="(\/[^"#?]*)/g)].map((m) => m[1]),
  );
}
assert.deepEqual(
  [...paths].filter((p) => !contextualTargets.has(p)),
  [],
  'Missing contextual links',
);
for (const href of contextualTargets)
  if (!paths.has(href)) {
    const response = await fetch(host + href, { redirect: 'manual' });
    assert.equal(response.status, 200, href);
  }
let visited = new Set(['/']);
for (let i = 0; i < 3; i++)
  for (const p of [...visited]) {
    for (const link of links.get(p) || []) if (paths.has(link)) visited.add(link);
  }
assert.deepEqual(
  [...paths].filter((p) => !visited.has(p)),
  [],
);
for (const path of [
  '/account',
  '/alerts',
  '/watchlist',
  '/portfolios',
  '/reports',
  '/analytics/launchpads',
  '/embed/discovery',
  '/tokens/invalid',
]) {
  assert(!paths.has(path));
  const html = await (await get(path)).text();
  assert.match(html, /name="robots" content="noindex/, path);
}
assert.equal(
  new URL((await get('/analytics/stocks', 308)).headers.get('location'), host).pathname,
  '/stocks',
);
const image = await get('/social-card');
assert.match(image.headers.get('content-type'), /^image\/png/);
const bytes = Buffer.from(await image.arrayBuffer());
assert.equal(bytes.readUInt32BE(16), 1200);
assert.equal(bytes.readUInt32BE(20), 630);
console.log(
  urls.length,
  'public pages verified. Canonicals, headings, metadata, structured data, link depth, exclusions, redirect and social card passed.',
);
