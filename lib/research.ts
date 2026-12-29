import type { AccumulationSignalItem } from '@/types/coingecko';

export function research(rows: AccumulationSignalItem[]) {
  const items = rows.map(row => {
    const m = row.metrics;
    return {
      row,
      volume: m.availability.volume24h && m.volume24hUsd >= 0 && Number.isFinite(m.volume24hUsd) ? m.volume24hUsd : null,
      drift: m.availability.priceDrift6h && Number.isFinite(m.priceDrift6hPct) ? m.priceDrift6hPct : null,
      flow: m.availability.flow1h ? m.h1Buys - m.h1Sells : null,
    };
  });
  const changes = items.flatMap(i => i.drift === null ? [] : [i.drift]).sort((a,b) => a-b);
  const mid = Math.floor(changes.length / 2);
  const measured = items.filter(i => i.volume !== null).sort((a,b) => b.volume! - a.volume!);
  return {
    items, measured, flow: items.filter(i => i.flow !== null),
    median: !changes.length ? null : changes.length % 2 ? changes[mid] : (changes[mid-1] + changes[mid])/2,
    changes: changes.length,
  };
}
