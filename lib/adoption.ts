import type { TokenizedStock } from '@/types/tokenizedStocks';

export function participation(assets: TokenizedStock[]) {
  const groups = new Map<string, TokenizedStock[]>();
  for (const asset of assets) {
    const name = asset.issuer.name;
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name)!.push(asset);
  }
  return Array.from(groups, ([issuer, listings]) => {
    const observed = listings.filter(a => !a.stale && a.volume24hUsd !== null &&
      Number.isFinite(a.volume24hUsd) && a.volume24hUsd >= 0);
    const active = observed.filter(a => a.volume24hUsd! > 0).length;
    return { issuer, total: listings.length, observed: observed.length, active,
      percent: observed.length ? 100 * active / observed.length : null };
  });
}
