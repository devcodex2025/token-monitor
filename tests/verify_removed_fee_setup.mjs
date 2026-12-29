import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

for (const file of ['app/account/fee-setup/page.tsx', 'components/FeeAccountSetup.tsx']) {
  assert.equal(existsSync(file), false, `Removed operator interface must not exist: ${file}`);
}
assert.doesNotMatch(readFileSync('app/commerce.css', 'utf8'), /\.tm-fee-setup/);
for (const directory of ['app', 'components']) {
  for (const file of readdirSync(directory, { recursive: true }).filter(file => /\.[cm]?[jt]sx?$/.test(file))) {
    const text = readFileSync(`${directory}/${file}`, 'utf8');
    assert.doesNotMatch(text, /FeeAccountSetup|\/account\/fee-setup/, `Removed interface reference in ${directory}/${file}`);
  }
}
if (process.argv.includes('--built')) {
  const manifest = JSON.parse(readFileSync('.next/server/app-paths-manifest.json', 'utf8'));
  assert.equal(Object.keys(manifest).some(route => route.includes('/account/fee-setup')), false);
  assert.ok(manifest['/account/page'], 'Account route must remain present');
}
console.log('Fee setup route, component, styles and app references absent; account preserved.');
