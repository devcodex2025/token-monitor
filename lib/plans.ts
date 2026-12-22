import { MAX_IMPORT_ROWS } from './portfolioImportFormat';

export const TMR = 'AUJgYtx8hif6tWxd79hGdwiitKMxsVRrSpz8hT4uBAGS';
export const swapUrl = (sell = 'So11111111111111111111111111111111111111112') =>
  'https://jup.ag/swap?sell=' + sell + '&buy=' + TMR;
export const plans = {
  free: { name: 'Free', limit: 10, description: 'Follow a focused list and try paper trading.' },
  standard: {
    name: 'Standard',
    limit: 50,
    description: 'Compare more tokens and test a wider mix of positions.',
  },
  premium: {
    name: 'Premium',
    limit: 200,
    features: [`Percentage-based JSON import for stock and crypto demo portfolios (up to ${MAX_IMPORT_ROWS} assets per import)`],
    description: 'Monitor large watchlists across crypto and tokenized stocks.',
  },
} as const;
export type Plan = keyof typeof plans;
export type PaidPlan = Exclude<Plan, 'free'>;

export const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
export const bags = 'https://bags.fm/' + TMR;
export const prices = { free: 0, standard: 30, premium: 60 } as const;

export type BillingPeriod = 'monthly' | 'annual';
export const annualDiscount = { free: 0, standard: 15, premium: 20 } as const;
export function planPrice(plan: Plan, period: BillingPeriod) {
  if (period === 'monthly') return prices[plan];
  return (prices[plan] * 12 * (100 - annualDiscount[plan])) / 100;
}
export function planExpiry(start: number, period: BillingPeriod) {
  return start + (period === 'annual' ? 365 : 30) * 86400000;
}

export function formatTmr(units: string) {
  const n = BigInt(units);
  const fraction = (n % 1000000000n).toString().padStart(9, '0').replace(/0+$/, '');
  return (n / 1000000000n).toLocaleString('en-US') + (fraction ? '.' + fraction : '') + ' $TMR';
}
