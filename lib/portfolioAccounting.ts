export const QUANTITY_SCALE = 100_000_000n;
export const MAX_QUANTITY_UNITS = 9_000_000_000_000_000_000n;
export const DEFAULT_FEE_BPS = 10n;
export const DEFAULT_SLIPPAGE_BPS = 20n;

export function parseUsdToCents(value: string | number): bigint | null {
  const text = typeof value === 'number'
    ? value.toString()
    : value.trim();
  if (!text || text.length > 40) return null;
  const match = /^(\d+(?:\.\d{0,2})?)$/.exec(text);
  if (!match) return null;
  const [whole, fraction = ''] = text.split('.');
  const cents =
    BigInt(whole || '0') * 100n +
    BigInt((fraction + '00').slice(0, 2));
  return cents;
}

export function parseQuantityUnits(value: string | number): bigint | null {
  const text = typeof value === 'number'
    ? value.toString()
    : value.trim();
  if (!text || text.length > 40) return null;
  const match = /^(\d+(?:\.\d{0,8})?)$/.exec(text);
  if (!match) return null;
  const [whole, fraction = ''] = text.split('.');
  const units = BigInt(whole || '0') * QUANTITY_SCALE + BigInt((fraction + '00000000').slice(0, 8));
  return units <= MAX_QUANTITY_UNITS ? units : null;
}

export function quantityUnitsToString(units: bigint): string {
  if (units === 0n) return '0';
  const whole = units / QUANTITY_SCALE;
  const fraction = (units % QUANTITY_SCALE)
    .toString()
    .padStart(8, '0')
    .replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : whole.toString();
}

export function centsToUsdString(cents: bigint): string {
  const negative = cents < 0n;
  const absolute = negative ? -cents : cents;
  const whole = absolute / 100n;
  const fraction = (absolute % 100n).toString().padStart(2, '0');
  return `${negative ? '-' : ''}${whole}.${fraction}`;
}

export function usdStringToCentsText(cents: bigint): string {
  return centsToUsdString(cents);
}

export function grossValueCents(
  quantityUnits: bigint,
  priceUsdCents: bigint
): bigint {
  if (quantityUnits <= 0n || priceUsdCents <= 0n) return 0n;
  const product = quantityUnits * priceUsdCents;
  return (product + QUANTITY_SCALE / 2n) / QUANTITY_SCALE;
}

export function percentageOfCents(
  cents: bigint,
  percentage: bigint
): bigint {
  if (cents <= 0n || percentage <= 0n) return 0n;
  return (cents * percentage + 5000n) / 10000n;
}

export function calculateFeeCents(grossCents: bigint, feeBps: bigint): bigint {
  if (grossCents <= 0n) return 0n;
  return (grossCents * feeBps + 5000n) / 10000n;
}

export function calculateSlippageCents(
  grossCents: bigint,
  slippageBps: bigint
): bigint {
  if (grossCents <= 0n) return 0n;
  return (grossCents * slippageBps + 5000n) / 10000n;
}

/** Token unit prices use 12 decimal USD places; cash and PnL remain integer cents. */
export const PRICE_SCALE = 1_000_000_000_000n;
export const PRICE_UNITS_PER_CENT = PRICE_SCALE / 100n;

export function parseUsdPriceUnits(value: string | number): bigint | null {
  let text: string;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0 || value >= 1e15) return null;
    text = value.toFixed(12);
  } else {
    text = value.trim();
  }
  if (text.length > 40) return null;
  const match = /^(\d+)(?:\.(\d{1,12}))?$/.exec(text);
  if (!match) return null;
  return BigInt(match[1]) * PRICE_SCALE + BigInt(((match[2] || '') + '000000000000').slice(0, 12));
}

export function priceUnitsToUsdString(units: bigint): string {
  const negative = units < 0n; const absolute = negative ? -units : units;
  const whole = absolute / PRICE_SCALE;
  const fraction = (absolute % PRICE_SCALE).toString().padStart(12, '0').replace(/0+$/, '');
  return `${negative ? '-' : ''}${whole}${fraction ? `.${fraction}` : ''}`;
}

export function priceUnitsToCents(units: bigint): bigint {
  return (units + PRICE_UNITS_PER_CENT / 2n) / PRICE_UNITS_PER_CENT;
}

export function grossValueCentsFromPriceUnits(quantityUnits: bigint, priceUnits: bigint, rounding: 'nearest' | 'down' = 'nearest'): bigint {
  if (quantityUnits <= 0n || priceUnits <= 0n) return 0n;
  const denominator = QUANTITY_SCALE * PRICE_SCALE;
  return (quantityUnits * priceUnits * 100n + (rounding === 'nearest' ? denominator / 2n : 0n)) / denominator;
}

export function averagePriceUnits(costCents: bigint, quantityUnits: bigint): bigint {
  if (costCents <= 0n || quantityUnits <= 0n) return 0n;
  return (costCents * PRICE_UNITS_PER_CENT * QUANTITY_SCALE + quantityUnits / 2n) / quantityUnits;
}

/** Return null when a legacy cent price would misstate the price by over 1%. */
export function legacyPriceCents(units: bigint): string | null {
  if (units <= 0n) return null;
  const cents = priceUnitsToCents(units);
  if (cents <= 0n) return null;
  const rounded = cents * PRICE_UNITS_PER_CENT;
  const difference = rounded > units ? rounded - units : units - rounded;
  return difference * 100n <= units ? cents.toString() : null;
}
