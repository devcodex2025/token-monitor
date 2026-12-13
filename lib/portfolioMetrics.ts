export interface TradeSample {
  assetMint: string;
  side: 'buy' | 'sell';
  quantityUnits: string;
  executedAt: number;
  realizedPnlCents: string | null;
  tradingFeeCents: string;
}

export function tradeMetrics(trades: TradeSample[]) {
  const inventory = new Map<string, { units: bigint; entry: bigint }>();
  let gains = 0n, losses = 0n, fees = 0n, holdingMs = 0n;
  let best: bigint | null = null, worst: bigint | null = null;
  let wins = 0, losing = 0, closed = 0;
  let validTimes = true;
  for (const trade of trades) {
    fees += BigInt(trade.tradingFeeCents);
    const units = BigInt(trade.quantityUnits);
    const time = BigInt(trade.executedAt);
    const position = inventory.get(trade.assetMint) ?? { units: 0n, entry: 0n };
    if (trade.side === 'buy') {
      if (units <= 0n) { validTimes = false; continue; }
      position.entry = (position.entry * position.units + time * units) / (position.units + units);
      position.units += units;
      inventory.set(trade.assetMint, position);
      continue;
    }
    if (units <= 0n || units > position.units || time < position.entry) validTimes = false;
    else {
      holdingMs += time - position.entry;
      position.units -= units;
    }
    if (trade.realizedPnlCents === null) { validTimes = false; continue; }
    const pnl = BigInt(trade.realizedPnlCents);
    closed++;
    if (pnl > 0n) { gains += pnl; wins++; }
    if (pnl < 0n) { losses -= pnl; losing++; }
    if (best === null || pnl > best) best = pnl;
    if (worst === null || pnl < worst) worst = pnl;
  }
  return {
    realizedPnlCents: (gains - losses).toString(),
    totalFeesCents: fees.toString(),
    bestTradeCents: best?.toString() ?? null,
    worstTradeCents: worst?.toString() ?? null,
    completedTradeCount: closed,
    profitableClosedTrades: wins,
    unprofitableClosedTrades: losing,
    breakEvenTrades: closed - wins - losing,
    winRate: closed ? Math.round(10000 * wins / closed) / 100 : null,
    profitFactor: losses > 0n ? Number(gains) / Number(losses) : null,
    averageHoldingPeriodMinutes: validTimes && closed ? Number(holdingMs) / 60000 / closed : null,
  };
}

interface Valuation { observedAt: number; portfolioValueCents: string }
const HOUR = 3600000;
const DAY = HOUR * 24;

// The current valuation and seven trailing daily marks. Never interpolate gaps.
export function valuationMetrics(rows: Valuation[], now: number) {
  const marks: Array<number | null> = Array(8).fill(null);
  let previous = now - DAY;
  let longestGap = 0;
  let peak = 0;
  let drawdown = 0;
  let count = 0;
  for (const row of rows) {
    const value = Number(row.portfolioValueCents);
    const age = now - row.observedAt;
    if (age < 0 || !Number.isFinite(value) || value < 0) continue;
    const day = Math.floor(age / DAY);
    if (day < marks.length && age % DAY <= HOUR) marks[day] = value;
    if (age > DAY) continue;
    count++;
    longestGap = Math.max(longestGap, row.observedAt - previous);
    previous = row.observedAt;
    peak = Math.max(peak, value);
    if (peak > 0) drawdown = Math.max(drawdown, (peak - value) / peak);
  }
  longestGap = Math.max(longestGap, now - previous);
  const current = previous === now && count > 0;
  const returns: number[] = [];
  for (let i = 1; i < marks.length; i++) {
    const start = marks[i], end = marks[i-1];
    if (start !== null && start > 0 && end !== null) returns.push(end / start - 1);
  }
  const mean = returns.reduce((sum, value) => sum + value, 0) / 7;
  return {
    dailyPortfolioChangePct: current && marks[0] !== null && marks[1] ? (marks[0] / marks[1] - 1) * 100 : null,
    maximumDrawdownPct: current && longestGap <= 2 * HOUR && peak > 0 ? drawdown * 100 : null,
    volatilityPct: current && returns.length === 7
      ? Math.sqrt(returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / 6) * 100 : null,
    coverage: { dailyMarks: marks.filter(value => value !== null).length, samples24h: count, largestGapMs: longestGap },
  };
}
