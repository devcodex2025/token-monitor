export const QUANTITY_SCALE = 100_000_000n;
export const DEFAULT_FEE_BPS = 10n;
export const DEFAULT_SLIPPAGE_BPS = 20n;

export function parseUsdToCents(value: string | number): bigint | null {
  const text = typeof value === 'number'
    ? value.toString()
    : value.trim();
  if (!text) return null;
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
  if (!text) return null;
  const match = /^(\d+(?:\.\d{0,8})?)$/.exec(text);
  if (!match) return null;
  const [whole, fraction = ''] = text.split('.');
  return (
    BigInt(whole || '0') * QUANTITY_SCALE +
    BigInt((fraction + '00000000').slice(0, 8))
  );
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
