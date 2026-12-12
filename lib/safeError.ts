/** Avoid logging request configs, provider headers, URLs, or upstream error bodies. */
export function safeErrorDetails(error: unknown): { name: string; status?: number; code?: string } {
  if (!error || typeof error !== 'object') return { name: 'UnknownError' };
  const value = error as { name?: unknown; code?: unknown; response?: { status?: unknown } };
  const status = typeof value.response?.status === 'number' ? value.response.status : undefined;
  // Codes come from libraries/providers and are restricted to simple identifiers.
  const code = typeof value.code === 'string' && /^[A-Z0-9_]{1,40}$/.test(value.code) ? value.code : undefined;
  const name = typeof value.name === 'string' && /^[A-Za-z0-9_]{1,50}$/.test(value.name) ? value.name : 'Error';
  return { name, ...(status === undefined ? {} : { status }), ...(code ? { code } : {}) };
}
