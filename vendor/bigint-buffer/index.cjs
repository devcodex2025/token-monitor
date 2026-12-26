'use strict';

// The package browser map selects a polyfill; Node keeps native Buffer identity.
const { Buffer } = require('buffer');

function bytes(value) {
  if (!(value instanceof Uint8Array)) throw new TypeError('Expected Uint8Array or Buffer');
  return Buffer.from(value);
}

function decode(buffer) {
  const hex = buffer.toString('hex');
  return hex.length ? BigInt('0x' + hex) : 0n;
}

function encode(value, width) {
  if (typeof value !== 'bigint') throw new TypeError('Expected bigint');
  if (value < 0n) throw new RangeError('Expected an unsigned bigint');
  if (!Number.isSafeInteger(width) || width < 0 || width > 0x7fffffff) {
    throw new RangeError('Expected a valid byte width');
  }
  if (width === 0) {
    if (value !== 0n) throw new RangeError('Value does not fit the byte width');
    return Buffer.alloc(0);
  }
  let hex = value.toString(16);
  if (hex.length > width * 2) throw new RangeError('Value does not fit the byte width');
  if (hex.length % 2) hex = '0' + hex;
  const result = Buffer.alloc(width);
  result.set(Buffer.from(hex, 'hex'), width - hex.length / 2);
  return result;
}

exports.toBigIntLE = function toBigIntLE(value) { return decode(bytes(value).reverse()); };
exports.toBigIntBE = function toBigIntBE(value) { return decode(bytes(value)); };
exports.toBufferLE = function toBufferLE(value, width) { return encode(value, width).reverse(); };
exports.toBufferBE = function toBufferBE(value, width) { return encode(value, width); };
