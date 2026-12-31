import { planExpiry, planPrice, type BillingPeriod } from './plans';

export type StandardTerm = { until: number; period: BillingPeriod };

// Paid orders end consecutively. Only credit the part of each Standard term
// covered by the new Premium interval, at that term's own daily rate.
export function standardCredit(terms: StandardTerm[], start: number, end: number) {
  let cents = 0;
  let cursor = start;
  for (const { until, period } of terms) {
    const duration = planExpiry(0, period);
    const overlap = Math.min(until, end) - Math.max(cursor, until - duration);
    if (overlap > 0) cents += planPrice('standard', period) * 100 * overlap / duration;
    cursor = Math.max(cursor, until);
    if (cursor >= end) break;
  }
  return Math.round(cents);
}

// Two tabs may pay discounted quotes for the same interval. Apply the second
// payment to the following interval, using only credit still available there.
export function concurrentPremiumExpiry(
  terms: StandardTerm[], start: number, period: BillingPeriod, quotedCredit: number,
) {
  const full = planExpiry(start, period);
  const price = planPrice('premium', period) * 100;
  let end = full;
  let credit = standardCredit(terms, start, end);
  while (credit < quotedCredit) {
    end = start + Math.floor((full - start) * (price - quotedCredit + credit) / price);
    const revised = standardCredit(terms, start, end);
    if (revised >= credit) break;
    credit = revised;
  }
  return end;
}
