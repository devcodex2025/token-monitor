import assert from 'node:assert/strict';
import { registerProductAnalytics, trackProductIntent, trackVerifiedCheckout } from '../lib/productAnalytics';

const receipt = 'e431c001-1127-4cc7-8000-202612270001';
assert.equal(trackVerifiedCheckout(receipt), false, 'No configured analytics means no observation');
const calls: unknown[] = [];
const stop = registerProductAnalytics((name, parameters) => { calls.push({ name, parameters }); return true; });
trackProductIntent({ name: 'sign_in_started', method: 'google', email: 'never-send@example.invalid' } as Parameters<typeof trackProductIntent>[0]);
trackProductIntent({ name: 'checkout_quote_ready', plan: 'premium', period: 'annual', wallet: 'never-send' } as Parameters<typeof trackProductIntent>[0]);
assert.equal(trackVerifiedCheckout(receipt), true);
assert.equal(trackVerifiedCheckout(receipt), false, 'Repeated verification on the same page is not another conversion');
assert.equal(trackVerifiedCheckout('invalid'), false);
assert.equal(trackProductIntent({ name: 'sign_in_started', method: 'invalid' } as never), false);
assert.deepEqual(calls, [
  { name: 'sign_in_started', parameters: { method: 'google' } },
  { name: 'checkout_quote_ready', parameters: { plan: 'premium', period: 'annual' } },
  { name: 'checkout_payment_verified', parameters: {} },
]);
assert.ok(!JSON.stringify(calls).includes(receipt));
stop();
assert.equal(trackProductIntent({ name: 'sign_in_started', method: 'wallet' }), false);
const stopBroken = registerProductAnalytics(() => { throw new Error('Provider unavailable'); });
assert.doesNotThrow(() => trackProductIntent({ name: 'sign_in_started', method: 'wallet' }));
stopBroken();
let boundedEvents = 0;
const stopBounded = registerProductAnalytics(() => { boundedEvents++; return true; });
for (let index = 0; index < 255; index++) {
  assert.equal(trackVerifiedCheckout('e431c001-1127-4cc7-8000-' + index.toString(16).padStart(12, '0')), true);
}
assert.equal(trackVerifiedCheckout('e431c001-1127-4cc7-8000-ffffffffffff'), false, 'Bound memory without evicting dedupe keys');
assert.equal(trackVerifiedCheckout(receipt), false, 'Old receipts remain deduped at capacity');
assert.equal(boundedEvents, 255);
stopBounded();
console.log('Product analytics allowlist, privacy, per-page dedupe and failure isolation passed');
