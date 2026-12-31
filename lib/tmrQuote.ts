import { TMR, USDC, planPrice, type BillingPeriod, type PaidPlan } from './plans';

export class CheckoutError extends Error {}
export const quoteFailure =
  'No reliable $TMR to USDC route. Payments are paused. Do not send tokens manually.';

async function jupiter(inputMint: string, outputMint: string, amount: bigint) {
  const params = new URLSearchParams({
    inputMint,
    outputMint,
    amount: String(amount),
    slippageBps: '100',
  });
  const response = await fetch('https://api.jup.ag/swap/v2/order?' + params, {
    cache: 'no-store',
    signal: AbortSignal.timeout(5000),
    headers: process.env.JUPITER_API_KEY ? { 'x-api-key': process.env.JUPITER_API_KEY } : {},
  });
  if (!response.ok) throw new CheckoutError(quoteFailure);
  return response.json();
}

// First estimate the purchase, then size against the minimum proceeds of a full sale.
// Never use spot, a cached rate or a client-supplied token price for settlement.
export async function quotePlan(plan: PaidPlan, request = jupiter, period: BillingPeriod = 'monthly', creditCents = 0) {
  const cents = planPrice(plan, period) * 100 - creditCents;
  if (!Number.isSafeInteger(cents) || cents <= 0 || creditCents < 0) throw new CheckoutError(quoteFailure);
  const target = BigInt(cents) * 10000n;
  async function rate(input: string, output: string, amount: bigint) {
    const q = await request(input, output, amount);
    if (
      q?.error ||
      q?.inputMint !== input ||
      q.outputMint !== output ||
      q.inAmount !== String(amount) ||
      q.swapMode !== 'ExactIn' ||
      !Array.isArray(q.routePlan) || !q.routePlan.length ||
      typeof q.otherAmountThreshold !== 'string' || !/^[1-9]\d{0,19}$/.test(q.otherAmountThreshold) ||
      typeof q.outAmount !== 'string' || !/^[1-9]\d{0,19}$/.test(q.outAmount) ||
      BigInt(q.outAmount) > 18446744073709551615n ||
      BigInt(q.otherAmountThreshold) > BigInt(q.outAmount) ||
      BigInt(q.otherAmountThreshold) < BigInt(q.outAmount) * 99n / 100n ||
      (typeof q.priceImpactPct !== 'number' &&
        (typeof q.priceImpactPct !== 'string' || !/^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(q.priceImpactPct))) ||
      (q.outUsdValue !== undefined && !(Number.isFinite(q.outUsdValue) && q.outUsdValue > 0)) ||
      !Number.isFinite(Number(q.priceImpactPct)) ||
      Math.abs(Number(q.priceImpactPct)) > 0.05
    )
      throw new CheckoutError(quoteFailure);
    return BigInt(q.otherAmountThreshold);
  }
  try {
    const estimate = await rate(USDC, TMR, target);
    let units = estimate;
    for (let i = 0; i < 5; i++) {
      const proceeds = await rate(TMR, USDC, units);
      if (proceeds >= target && proceeds * 100n <= target * 102n) return units;
      units = (units * target + proceeds - 1n) / proceeds;
      if (units * 100n > estimate * 115n || units <= 0n || units > 18446744073709551615n) break;
    }
  } catch {
    throw new CheckoutError(quoteFailure);
  }
  throw new CheckoutError(quoteFailure);
}
