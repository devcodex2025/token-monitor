import { Buffer } from 'buffer';

/** Legacy SPL helpers reference the global Buffer even in their browser build. */
export function ensureSolanaBuffer() {
  const runtime = globalThis as { Buffer?: typeof Buffer };
  runtime.Buffer ??= Buffer;
}
