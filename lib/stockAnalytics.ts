import type { TokenizedStock } from '@/types/tokenizedStocks';

/** Rank over the full covered sample, not just the top-gainer subset. */
export function rankStockChanges(assets: TokenizedStock[], limit = 10) {
  const covered = assets.filter((asset) => asset.change24hPct !== null && Number.isFinite(asset.change24hPct));
  return {
    gainers: [...covered].sort((a, b) => b.change24hPct! - a.change24hPct!).slice(0, limit),
    losers: [...covered].sort((a, b) => a.change24hPct! - b.change24hPct!).slice(0, limit),
  };
}

export function distribution(assets: TokenizedStock[], group: (asset: TokenizedStock) => string) {
  const counts = new Map<string, number>();
  for (const asset of assets) {
    const label = group(asset).trim() || 'Unknown';
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return Array.from(counts, ([label, count]) => ({
    label, count, share: 100 * count / assets.length,
  })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}
