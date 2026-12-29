import type { Pair } from './stockSessions';

function compare(first: Pair, last: Pair) {
  const token = (last.price / first.price - 1) * 100;
  const equity = (last.reference / first.reference - 1) * 100;
  if (![token, equity, token - equity].every(Number.isFinite) || first.time >= last.time) return null;
  return { from: first.time, to: last.time, token, equity, spread: token - equity };
}

export function stockReturns(pairs: Pair[]) {
  const ordered = [...pairs].sort((a,b) => a.time - b.time);
  return {
    total: ordered.length < 2 ? null : compare(ordered[0], ordered[ordered.length - 1]),
    intervals: ordered.slice(1).flatMap((end,i) => compare(ordered[i],end) ?? []),
  };
}
