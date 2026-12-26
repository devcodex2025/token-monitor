import type { Buffer } from 'buffer';

export function toBigIntLE(value: Uint8Array): bigint;
export function toBigIntBE(value: Uint8Array): bigint;
export function toBufferLE(value: bigint, width: number): Buffer;
export function toBufferBE(value: bigint, width: number): Buffer;
