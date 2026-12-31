import { plans, type Plan } from './plans';

export const planOrder: Plan[] = ['free', 'standard', 'premium'];
export type PlanFeature = 'shared-monitor' | 'json-import' | 'tokens' | 'stocks' | 'positions';
export const featureNames: Record<PlanFeature, string> = {
  'shared-monitor': 'Live Monitor with the shared Helius key',
  'json-import': 'JSON batch import',
  tokens: 'More watched tokens',
  stocks: 'More watched tokenized stocks',
  positions: 'More open demo positions',
};

export function requiredFeaturePlan(feature: PlanFeature, count = 0): Plan | null {
  if (feature === 'json-import') return 'premium';
  if (feature === 'shared-monitor') return 'standard';
  return planOrder.find(plan => plans[plan].limit > count) ?? null;
}

export function planIncludesFeature(plan: Plan, feature: PlanFeature, count = 0) {
  const required = requiredFeaturePlan(feature, count);
  return required !== null && planOrder.indexOf(plan) >= planOrder.indexOf(required);
}
