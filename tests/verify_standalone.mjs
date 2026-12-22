import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const files = readdirSync('.next/standalone', { recursive: true }).map(file => file.replaceAll('\\', '/'));
assert.ok(files.includes('server.js'));
assert.deepEqual(files.filter(file => /\.sqlite(?:-.*)?$|^env\/|^\.env\.local$/.test(file)), []);
assert.ok(files.some(file => file.startsWith('node_modules/sharp/')));
const requireStandalone = createRequire(new URL('../.next/standalone/server.js', import.meta.url));
const sharp = requireStandalone('sharp');
const png = await sharp({ create: {width: 2,height: 2,channels: 3,background: 'black'} }).png().toBuffer();
assert.ok(png.length > 0);
console.log('Standalone bundle excludes local database and credential files and can process images');
