export class RequestJsonError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function readRequestJson(request: Request, maxBytes: number): Promise<unknown> {
  if (request.headers.get('sec-fetch-site') === 'cross-site') {
    throw new RequestJsonError('Cross-site requests are not allowed.', 403);
  }
  return readBoundedJson(request, maxBytes);
}

export async function readBoundedJson(request: Request | Response, maxBytes: number): Promise<unknown> {
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new RequestJsonError('Send an application/json request.', 415);
  }
  if (Number(request.headers.get('content-length')) > maxBytes) {
    throw new RequestJsonError('JSON is too large.', 413);
  }
  const reader = request.body?.getReader();
  if (!reader) throw new RequestJsonError('A JSON body is required.', 400);
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false });
  let size = 0;
  let input = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(input + decoder.decode());
      size += value.byteLength;
      if (size > maxBytes) throw new RequestJsonError('JSON is too large.', 413);
      input += decoder.decode(value, { stream: true });
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    if (error instanceof RequestJsonError) throw error;
    throw new RequestJsonError('Invalid JSON.', 400);
  } finally {
    reader.releaseLock();
  }
}
