export type TrackedPosition = {
  mint: string | null;
  name: string | null;
  symbol: string | null;
  amount: number;
  priceUsd: number | null;
  valueUsd: number | null;
};

export type TrackedPortfolio = {
  positions: TrackedPosition[];
  positionCount: number;
  balanceUpdatedAt: number;
  quotesUpdatedAt: number | null;
  pricedCount: number;
  quoteLimit: number;
  quoteCoverageLimited: boolean;
  pricedValueUsd: number | null;
  quotesUnavailable: boolean;
};
