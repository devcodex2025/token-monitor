import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { Buffer } from 'buffer';
import * as esm from 'bigint-buffer';
import { u64, u128, u192, u256, u64be, u128be, u192be, u256be } from '@solana/buffer-layout-utils';
import { createTransferCheckedInstruction, decodeTransferCheckedInstruction } from '@solana/spl-token';
import { PublicKey } from '@solana/web3.js';

const require = createRequire(import.meta.url);
const api = require('bigint-buffer');

test('local replacement is installed for both CommonJS and ESM consumers', () => {
  assert.equal(require('bigint-buffer/package.json').name, '@token-monitor/bigint-buffer');
  for (const name of ['toBigIntLE', 'toBigIntBE', 'toBufferLE', 'toBufferBE']) {
    assert.equal(esm[name], api[name]);
  }
});

test('unsigned conversion vectors, offset views and input preservation', () => {
  const input = Buffer.from([255, 0x12, 0x34, 255]);
  const view = new Uint8Array(input.buffer, input.byteOffset + 1, 2);
  assert.equal(api.toBigIntBE(view), 0x1234n);
  assert.equal(api.toBigIntLE(view), 0x3412n);
  assert.deepEqual(input, Buffer.from([255, 0x12, 0x34, 255]));
  assert.equal(api.toBigIntBE(Buffer.alloc(0)), 0n);
  assert.equal(api.toBigIntLE(Buffer.alloc(0)), 0n);
  assert.equal(api.toBufferBE(0x1234n, 4).toString('hex'), '00001234');
  assert.equal(api.toBufferLE(0x1234n, 4).toString('hex'), '34120000');
});

test('round trips include full-width values and buffers longer than32bytes', () => {
  for (const width of [1, 2, 4, 8, 16, 24, 32, 33, 64, 128]) {
    for (const value of [0n, 1n, (1n << BigInt(width * 8)) - 1n]) {
      for (const endian of ['LE', 'BE']) {
        const output = api['toBuffer' + endian](value, width);
        assert.equal(output.length, width);
        assert.equal(Buffer.isBuffer(output), true);
        assert.equal(api['toBigInt' + endian](output), value);
      }
    }
  }
});

test('invalid values fail closed instead of truncation or unsafe allocation', () => {
  for (const encode of [api.toBufferBE, api.toBufferLE]) {
    assert.equal(encode(0n, 0).length, 0);
    for (const [value, width] of [[-1n, 8], [256n, 1], [1n, 0], [0n, -1], [0n, 1.5], [0n, NaN], [0n, Infinity], [0n, 0x80000000]]) {
      assert.throws(() => encode(value, width), RangeError);
    }
    assert.throws(() => encode(1, 8), TypeError);
  }
  assert.throws(() => api.toBigIntLE('1234'), TypeError);
  assert.throws(() => api.toBigIntBE(new Uint16Array([1])), TypeError);
});

test('actual Solana layouts preserve unsigned values and offsets', () => {
  for (const make of [u64, u128, u192, u256, u64be, u128be, u192be, u256be]) {
    const layout = make();
    for (const value of [0n, 123456789n, (1n << BigInt(layout.span * 8)) - 1n]) {
      const output = Buffer.alloc(layout.span + 4, 0xa5);
      layout.encode(value, output, 2);
      assert.equal(layout.decode(output, 2), value);
      assert.equal(output[0], 0xa5);
      assert.equal(output.at(-1), 0xa5);
    }
  }
});

test('SPL payment instruction preserves amount above Number safe precision', () => {
  const address = new PublicKey('So11111111111111111111111111111111111111112');
  const amount = (1n << 64n) - 1n;
  const instruction = createTransferCheckedInstruction(address, address, address, address, amount, 9);
  const decoded = decodeTransferCheckedInstruction(instruction);
  assert.equal(decoded.data.amount, amount);
  assert.equal(decoded.data.decimals, 9);
});
