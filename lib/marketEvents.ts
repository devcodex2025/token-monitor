import type { AccumulationSignalItem } from '@/types/coingecko';

export type MarketEventType =
  | 'strong_accumulation'
  | 'buy_pressure'
  | 'volume_acceleration'
  | 'price_extension';

export interface MarketEvent {
  id: string;
  type: MarketEventType;
  severity: 'info' | 'watch' | 'risk';
  tokenAddress: string;
  tokenSymbol: string;
  tokenImage?: string | null;
  poolAddress: string;
  description: string;
  accumulationScore: number;
  observedAt: number;
}

export function detectMarketEvents(
  candidates: AccumulationSignalItem[],
  observedAt: number
): MarketEvent[] {
  const events: MarketEvent[] = [];

  for (const candidate of candidates) {
    const addEvent = (
      type: MarketEventType,
      severity: MarketEvent['severity'],
      description: string
    ) => {
      events.push({
        id: `${type}:${candidate.poolAddress}`,
        type,
        severity,
        tokenAddress: candidate.tokenAddress,
        tokenSymbol: candidate.tokenSymbol,
        tokenImage: candidate.tokenImage,
        poolAddress: candidate.poolAddress,
        description,
        accumulationScore: candidate.accumulationScore,
        observedAt,
      });
    };

    if (candidate.passedAllCriteria) {
      addEvent(
        'strong_accumulation',
        'info',
        'All configured accumulation criteria passed.'
      );
    } else if (candidate.criteria.buyPressure) {
      addEvent(
        'buy_pressure',
        'watch',
        'Buy pressure criteria passed; other accumulation criteria remain unconfirmed.'
      );
    }

    if (candidate.criteria.volumeAcceleration) {
      addEvent(
        'volume_acceleration',
        'watch',
        `Hourly volume accelerated ${candidate.metrics.volumeAccelerationRatio.toFixed(2)}x.`
      );
    }

    if (candidate.metrics.priceDrift6hPct > 25) {
      addEvent(
        'price_extension',
        'risk',
        `Price drifted ${candidate.metrics.priceDrift6hPct.toFixed(1)}% over 6h, above the configured entry range.`
      );
    }
  }

  return events.sort((left, right) => {
    const severityRank = { risk: 0, info: 1, watch: 2 };
    return (
      severityRank[left.severity] - severityRank[right.severity] ||
      right.accumulationScore - left.accumulationScore
    );
  });
}

export function filterEvents(events: MarketEvent[], severity: string, query: string) {
  const term = query.trim();
  return events.filter(event =>
    (!severity || event.severity === severity) &&
    (event.tokenSymbol.toLowerCase().includes(term.toLowerCase()) ||
      event.tokenAddress.includes(term) || event.poolAddress.includes(term))
  );
}
