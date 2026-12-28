// Best-effort public funnel observations, never the payment ledger.
type Intent =
  | { name: 'sign_in_started'; method: 'google' | 'wallet' }
  | { name: 'checkout_quote_ready'; plan: 'standard' | 'premium'; period: 'monthly' | 'annual' };
type EventName = Intent['name'] | 'checkout_payment_verified';
type Sink = (name: EventName, parameters: Record<string, string>) => boolean;
let sink: Sink | null = null;
const verifiedReceipts = new Set<string>(); // Local page lifetime only; never sent.

export function registerProductAnalytics(next: Sink) {
  sink = next;
  return () => { if (sink === next) sink = null; };
}

function emit(name: EventName, parameters: Record<string, string>) {
  try { return sink?.(name, parameters) === true; }
  catch { return false; } // Analytics must never interrupt auth or payment.
}

export function trackProductIntent(event: Intent) {
  if (event.name === 'sign_in_started' && ['google', 'wallet'].includes(event.method)) {
    return emit(event.name, { method: event.method });
  }
  if (event.name === 'checkout_quote_ready' && ['standard', 'premium'].includes(event.plan)
      && ['monthly', 'annual'].includes(event.period)) {
    return emit(event.name, { plan: event.plan, period: event.period });
  }
  return false;
}

export function trackVerifiedCheckout(reference: string) {
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(reference)
      || verifiedReceipts.has(reference) || verifiedReceipts.size >= 256) return false;
  if (!emit('checkout_payment_verified', {})) return false;
  verifiedReceipts.add(reference);
  return true;
}
