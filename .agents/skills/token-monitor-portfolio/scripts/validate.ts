import { closeSync, openSync, readSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

async function main() {
  const options = new Map<string, string>();
  const args = process.argv.slice(2);
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index];
    const value = args[index + 1];
    if (!['--repo', '--type', '--file'].includes(key) || !value || value.startsWith('--') || options.has(key)) {
      throw new Error('Use --repo <trusted checkout> --type <crypto|stocks> --file <JSON file>.');
    }
    options.set(key, value);
  }
  const repo = options.get('--repo');
  const file = options.get('--file');
  const type = options.get('--type');
  if (!repo || !file || (type !== 'crypto' && type !== 'stocks')) {
    throw new Error('Use --repo <trusted checkout> --type <crypto|stocks> --file <JSON file>.');
  }
  const root = path.resolve(repo);
  const { MAX_IMPORT_BYTES, FULL_WEIGHT, parseWeightedImport, sumImportWeight } =
    await import(pathToFileURL(path.join(root, 'lib/portfolioImportFormat.ts')).href) as typeof import('../../../../lib/portfolioImportFormat');
  const require = createRequire(path.join(root, 'package.json'));
  const { PublicKey } = require('@solana/web3.js') as typeof import('@solana/web3.js');
  const bytes = Buffer.alloc(MAX_IMPORT_BYTES + 1);
  const descriptor = openSync(file, 'r');
  let length = 0;
  try {
    while (length < bytes.length) {
      const size = readSync(descriptor, bytes, length, bytes.length - length, null);
      if (!size) break;
      length += size;
    }
  } finally {
    closeSync(descriptor);
  }
  if (length > MAX_IMPORT_BYTES) throw new Error(`File exceeds ${MAX_IMPORT_BYTES} UTF-8 bytes.`);
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length)));
  } catch {
    throw new Error('File must contain valid UTF-8 JSON.');
  }
  const rows = parseWeightedImport(value);
  for (const [index, row] of rows.entries()) {
    try {
      if (new PublicKey(row.mint).toBase58() !== row.mint) throw new Error('Noncanonical key');
    } catch {
      throw new Error(`Row ${index + 1}: mint must decode to a canonical 32-byte Solana public key.`);
    }
  }
  if (sumImportWeight(rows) !== FULL_WEIGHT) throw new Error('Weights must total exactly 100%.');
  console.error(`Validated ${type} JSON structure only, not identity, class, availability or prices. Use the app import preview before confirmation.`);
  process.stdout.write(JSON.stringify(rows, null, 2) + '\n');
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Portfolio validation failed.');
  process.exitCode = 1;
});
