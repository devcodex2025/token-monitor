export function calculatePriceDivergencePct(
  priceUsd: number,
  referencePriceUsd: number
): number | null {
  if (
    !Number.isFinite(priceUsd) ||
    !Number.isFinite(referencePriceUsd) ||
    priceUsd <= 0 ||
    referencePriceUsd <= 0
  ) {
    return null;
  }

  return ((priceUsd - referencePriceUsd) / referencePriceUsd) * 100;
}
