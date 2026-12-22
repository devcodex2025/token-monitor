import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const files = readdirSync('app', { recursive: true })
  .map(path => path.replaceAll('\\', '/'))
  .filter((path) =>
    /(^|\/)(page\.tsx|route\.tsx?|robots\.ts|sitemap\.ts|opengraph-image\.tsx)$/.test(path),
  )
  .sort();
const manifest = JSON.parse(readFileSync('.next/server/app-paths-manifest.json', 'utf8'));
const rows = [];
for (const path of files) {
  const metadata = { 'robots.ts': '/robots.txt/route', 'sitemap.ts': '/sitemap.xml/route' };
  const key =
    metadata[path] ??
    '/' + path.replace(/\.tsx?$/, '').replace(/opengraph-image$/, 'opengraph-image/route');
  assert.ok(manifest[key], 'Missing in Next production manifest: ' + key);
  const url = key.replace(/\/(page|route)$/, '') || '/';
  const methods = /route\.tsx?$/.test(path)
    ? [
        ...readFileSync('app/' + path, 'utf8').matchAll(
          /(?:export (?:async )?function |handler as )(GET|POST|DELETE|PATCH|PUT|OPTIONS|HEAD)\b/g,
        ),
      ]
        .map((match) => match[1])
        .sort()
    : ['GET'];
  assert.ok(methods.length, 'No methods for ' + url);
  rows.push('| `' + url + '` | ' + methods.join(', ') + ' | [source](../app/' + path + ') |');
}
const text = [
  '# Application routes',
  '',
  'This inventory checks App Router entry points against the production build. HTTP methods are declared handlers. An entry confirms routing only. See [implementation status](../IMPLEMENTATION_STATUS.md) for tested behavior and dependencies, and [public API](guides/PUBLIC_API.md) for the versioned contract.',
  '',
  'Run `node tests/verify_route_inventory.mjs` after building. Append `--write` to regenerate this file after route changes.',
  '',
  '| Route | Methods | Entry point |',
  '|---|---|---|',
  ...rows,
  '',
].join('\n');
if (process.argv.includes('--write')) writeFileSync('docs/ROUTES.md', text);
else assert.equal(readFileSync('docs/ROUTES.md', 'utf8').replaceAll('\r\n', '\n'), text);
console.log(rows.length, 'application routes verified against build');
