import { isJupiterBuildPreparation, MAX_FEE_ACCOUNT_AGE_MS, type prepareJupiterBuildRequest } from './jupiterBuildRequest';
import { APPROVED_SWAP_FEE_BPS } from './jupiterFeePolicy';
import { inspectJupiterInstructionEnvelope } from './jupiterBuildInstructions';

const maxBodyBytes = 256 * 1024;
const maxUnits = 18_446_744_073_709_551_615n;
type Preparation = ReturnType<typeof prepareJupiterBuildRequest>;
type FailureKind = 'unavailable' | 'rate_limited' | 'invalid_response' | 'expired' | 'no_route';

export class JupiterBuildQuoteError extends Error {
  constructor(readonly kind: FailureKind, readonly retryAt?: number) {
    super(kind === 'rate_limited' ? 'Swap quotes are rate limited. Try again later.' : 'A verified swap quote is temporarily unavailable.');
  }
}

function fresh(request: Preparation, now: number) {
  if (!Number.isSafeInteger(now) || now < request.feeAccountObservedAt ||
      now - request.feeAccountObservedAt >= MAX_FEE_ACCOUNT_AGE_MS) throw new JupiterBuildQuoteError('expired');
}

async function bounded<T>(work: () => Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) throw new JupiterBuildQuoteError('unavailable');
  let abort!: () => void;
  const interrupted = new Promise<never>((_, reject) => {
    abort = () => reject(new JupiterBuildQuoteError('unavailable'));
    signal.addEventListener('abort', abort, { once: true });
  });
  try { return await Promise.race([work(), interrupted]); }
  finally { signal.removeEventListener('abort', abort); }
}

async function readJson(response: Response, signal: AbortSignal): Promise<unknown> {
  if (response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json' ||
      Number(response.headers.get('content-length')) > maxBodyBytes || !response.body) {
    void response.body?.cancel().catch(() => {});
    throw new JupiterBuildQuoteError('invalid_response');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let text = '';
  try {
    while (true) {
      const chunk = await bounded(() => reader.read(), signal);
      if (chunk.done) return JSON.parse(text + decoder.decode());
      size += chunk.value.byteLength;
      if (size > maxBodyBytes) throw new JupiterBuildQuoteError('invalid_response');
      text += decoder.decode(chunk.value, { stream: true });
    }
  } catch (error) {
    void reader.cancel().catch(() => {});
    throw error;
  } finally { reader.releaseLock(); }
}

function units(value: unknown) {
  if (typeof value !== 'string' || !/^[1-9]\d{0,19}$/.test(value) || BigInt(value) > maxUnits) {
    throw new JupiterBuildQuoteError('invalid_response');
  }
  return BigInt(value);
}

/**
 * Read-only provider boundary, not a transaction builder or approval endpoint.
 * Returns no raw instructions. Fee application must be independently decoded
 * and reconciled later; request parameters alone are not proof of collection.
 */
async function fetchBuildResponse(
  request: unknown,
  options: { fetcher?: typeof fetch; apiKey?: string; now?: () => number } = {},
) {
  if (!isJupiterBuildPreparation(request)) throw new JupiterBuildQuoteError('invalid_response');
  const clock = options.now ?? Date.now;
  fresh(request, clock());
  const signal = AbortSignal.timeout(5000);
  try {
    const response = await bounded(() => (options.fetcher ?? fetch)(request.url, {
      method: 'GET', cache: 'no-store', redirect: 'error', signal,
      headers: {
        Accept: 'application/json',
        'x-client-platform': 'devtools.skills.integrating-jupiter',
        ...(options.apiKey ? { 'x-api-key': options.apiKey } : {}),
      },
    }), signal);
    if (!response.ok) {
      const reset = Number(response.headers.get('x-ratelimit-reset')) * 1000;
      const now = clock();
      if (response.status === 400 && response.headers.get('content-type')?.split(';')[0].trim() === 'application/json') {
        const error = await readJson(response, signal) as { error?: unknown; errorCode?: unknown } | null;
        fresh(request, clock());
        if (error?.error === 'Not tradable' || error?.error === 'No routes found' ||
            error?.errorCode === 'TOKEN_NOT_TRADABLE' ||
            error?.errorCode === 'NO_ROUTES_FOUND' || error?.errorCode === 'COULD_NOT_FIND_ANY_ROUTE') {
          throw new JupiterBuildQuoteError('no_route');
        }
        throw new JupiterBuildQuoteError('unavailable');
      }
      void response.body?.cancel().catch(() => {});
      fresh(request, now);
      if (response.status === 429) {
        const retryAt = Number.isSafeInteger(reset) && reset >= now && reset <= now + 86400000 ? reset : now + 2000;
        throw new JupiterBuildQuoteError('rate_limited', retryAt);
      }
      throw new JupiterBuildQuoteError('unavailable');
    }
    const value = await readJson(response, signal);
    const receivedAt = clock();
    fresh(request, receivedAt);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new JupiterBuildQuoteError('invalid_response');
    const quote = value as Record<string, unknown>;
    const expected = new URL(request.url).searchParams;
    const out = units(quote.outAmount);
    const minimum = units(quote.otherAmountThreshold);
    const slippage = Number(expected.get('slippageBps'));
    const impact = typeof quote.priceImpactPct === 'string' && /^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(quote.priceImpactPct)
      ? Number(quote.priceImpactPct) : NaN;
    if (quote.error || quote.inputMint !== expected.get('inputMint') || quote.outputMint !== expected.get('outputMint') ||
        quote.inAmount !== expected.get('amount') || quote.swapMode !== request.requiredSwapMode ||
        quote.transactionVersion !== 0 || quote.slippageBps !== slippage ||
        minimum > out || minimum < out * BigInt(10000 - slippage) / 10000n ||
        !Number.isFinite(impact) || Math.abs(impact) > 0.05 ||
        !Array.isArray(quote.routePlan) || quote.routePlan.length === 0 || quote.routePlan.length > 64 ||
        quote.routePlan.some(step => !step || typeof step !== 'object' || Array.isArray(step) ||
          !step.swapInfo || typeof step.swapInfo !== 'object' || Array.isArray(step.swapInfo))) {
      throw new JupiterBuildQuoteError('invalid_response');
    }
    const summary = Object.freeze({
      inputMint: expected.get('inputMint')!, outputMint: expected.get('outputMint')!,
      inAmount: expected.get('amount')!, outAmount: out.toString(), minimumOutAmount: minimum.toString(),
      slippageBps: slippage, priceImpactRatio: quote.priceImpactPct as string, receivedAt,
      requestedFeeBps: APPROVED_SWAP_FEE_BPS, requestedFeeMint: request.feeMint,
      feeApplicationVerified: false as const, canSign: false as const,
    });
    return { summary, raw: quote, taker: expected.get('taker')! };
  } catch (error) {
    if (error instanceof JupiterBuildQuoteError) throw error;
    throw new JupiterBuildQuoteError('unavailable');
  }
}

type QuoteOptions = { fetcher?: typeof fetch; apiKey?: string; now?: () => number };

/** Read-only quote summary. Raw instructions and provider details are not exposed. */
export async function fetchJupiterBuildQuote(request: unknown, options: QuoteOptions = {}) {
  return (await fetchBuildResponse(request, options)).summary;
}

/** Internal review candidate, not a transaction builder or wallet approval. */
export async function fetchJupiterBuildCandidate(request: unknown, options: QuoteOptions = {}) {
  const { summary, raw, taker } = await fetchBuildResponse(request, options);
  try {
    const instructions = inspectJupiterInstructionEnvelope(raw, taker);
    return Object.freeze({ quote: summary, instructions, requiresInstructionPolicyReview: true as const,
      feeApplicationVerified: false as const, canSign: false as const });
  } catch { throw new JupiterBuildQuoteError('invalid_response'); }
}
