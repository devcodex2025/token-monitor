import assert from 'node:assert/strict';
import {
  calculateFeeCents,
  grossValueCents,
  parseQuantityUnits,
  parseUsdToCents,
  quantityUnitsToString,
  QUANTITY_SCALE,
  parseUsdPriceUnits,
  priceUnitsToUsdString,
  grossValueCentsFromPriceUnits,
  legacyPriceCents,
  averagePriceUnits,
} from '../lib/portfolioAccounting';

assert.equal(parseUsdToCents('100000'), 10_000_000n);
assert.equal(parseUsdToCents('0.01'), 1n);
assert.equal(parseUsdToCents('-1'), null);

const quantity = parseQuantityUnits('0.125');
assert.notEqual(quantity, null);
assert.equal(quantityUnitsToString(quantity!), '0.125');

const priceCents = 12_345n;
assert.equal(grossValueCents(quantity!, priceCents), 1_543n);
assert.equal(calculateFeeCents(1_543n, 10n), 2n);

const buyQuantity = parseQuantityUnits('0.5')!;
const buyCost = grossValueCents(buyQuantity, 10_000n) + 10n;
const additionalQuantity = parseQuantityUnits('0.5')!;
const additionalCost = grossValueCents(additionalQuantity, 12_000n) + 10n;
const combinedQuantity = buyQuantity + additionalQuantity;
const combinedCost = buyCost + additionalCost;
const weightedAverageCents =
  (combinedCost * QUANTITY_SCALE + combinedQuantity / 2n) /
  combinedQuantity;
assert.equal(weightedAverageCents, 11_020n);

const existingQuantity = combinedQuantity;
const soldQuantity = parseQuantityUnits('0.25')!;
const soldCost =
  (combinedCost * soldQuantity + existingQuantity / 2n) /
  existingQuantity;
const saleProceeds =
  grossValueCents(soldQuantity, 11_500n) - 10n;
const realizedPnl = saleProceeds - soldCost;
assert.equal(realizedPnl, 110n);

assert.equal(parseUsdPriceUnits('0.000000000001'), 1n);
assert.equal(parseUsdPriceUnits('0.0000000000001'), null);
assert.equal(priceUnitsToUsdString(10_020_000n), '0.00001002');
assert.equal(grossValueCentsFromPriceUnits(100_000_000_000_000n, 10_020_000n), 1002n);
assert.equal(averagePriceUnits(1003n, 100_000_000_000_000n), 10_030_000n);
assert.equal(legacyPriceCents(10_020_000n), null);
assert.equal(legacyPriceCents(100_000_000_000_000n), '10000');
assert.equal(parseQuantityUnits('90000000001'), null);
console.log('Demo portfolio decimal accounting checks passed.');
