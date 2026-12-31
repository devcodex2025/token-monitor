import assert from 'node:assert/strict';
import { requiredFeaturePlan, planIncludesFeature, planOrder } from '../lib/featurePlans';
import { plans } from '../lib/plans';

assert.equal(requiredFeaturePlan('shared-monitor'), 'standard');
assert.equal(requiredFeaturePlan('json-import'), 'premium');
assert.deepEqual(planOrder.map(plan => planIncludesFeature(plan, 'shared-monitor')), [false, true, true]);
assert.deepEqual(planOrder.map(plan => planIncludesFeature(plan, 'json-import')), [false, false, true]);
for (const feature of ['tokens', 'stocks', 'positions'] as const) {
  for (const [count, required] of [[9, 'free'], [10, 'standard'], [49, 'standard'], [50, 'premium'], [199, 'premium'], [200, null], [210, null]] as const) {
    assert.equal(requiredFeaturePlan(feature, count), required);
    for (const plan of planOrder) assert.equal(planIncludesFeature(plan, feature, count), plans[plan].limit > count);
  }
}
console.log('PASS: feature access and all capacity boundaries for Free, Standard and Premium.');
