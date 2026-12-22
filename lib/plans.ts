import { MAX_IMPORT_ROWS } from './portfolioImportFormat';

export const TMR = 'AUJgYtx8hif6tWxd79hGdwiitKMxsVRrSpz8hT4uBAGS';
export const swapUrl = (sell = 'So11111111111111111111111111111111111111112') =>
  'https://jup.ag/swap?sell=' + sell + '&buy=' + TMR;
export const plans = {
  free: { name: 'Free', limit: 10, description: 'Explore market analytics and try demo trading.' },
  standard: {
    name: 'Standard',
    limit: 50,
    description: 'Keep larger watchlists and test more positions.',
  },
  premium: {
    name: 'Premium',
    limit: 200,
    features: [`Percentage-based JSON import for stock and crypto demo portfolios (up to ${MAX_IMPORT_ROWS} assets per import)`],
    description: 'Manage large demo portfolios and import assets in batches.',
  },
} as const;
export type Plan = keyof typeof plans;
export type PaidPlan = Exclude<Plan, 'free'>;

export const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
export const bags = 'https://bags.fm/' + TMR;
export const prices = { free: 0, standard: 7, premium: 12 } as const;
export const annualPrices = { free: 0, standard: 70, premium: 120 } as const;

export type BillingPeriod = 'monthly' | 'annual';
export const billingDays = { monthly: 30, annual: 365 } as const;
export function planPrice(plan: Plan, period: BillingPeriod) {
  return (period === 'monthly' ? prices : annualPrices)[plan];
}
export function annualSavings(plan: PaidPlan) {
  const base = prices[plan] * 12;
  const amount = base - annualPrices[plan];
  return { base, amount, percent: (100 * amount / base).toFixed(2) };
}
export function annualMonthlyEquivalent(plan: PaidPlan) {
  return (annualPrices[plan] / 12).toFixed(2);
}
export function planExpiry(start: number, period: BillingPeriod) {
  return start + billingDays[period] * 86400000;
}

export function formatTmr(units: string) {
  const n = BigInt(units);
  const fraction = (n % 1000000000n).toString().padStart(9, '0').replace(/0+$/, '');
  return (n / 1000000000n).toLocaleString('en-US') + (fraction ? '.' + fraction : '') + ' $TMR';
}
