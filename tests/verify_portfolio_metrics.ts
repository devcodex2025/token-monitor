import assert from 'node:assert/strict';
import { tradeMetrics, valuationMetrics, type TradeSample } from '../lib/portfolioMetrics';
const sample = (minutes: number, pnl: string | null): TradeSample => ({
  assetMint:'abc', executedAt:minutes * 60000, quantityUnits:'100', tradingFeeCents:'1',
  realizedPnlCents:pnl, side:pnl === null ? 'buy' : 'sell',
});
const trades = [sample(0,null),sample(10,null),sample(15,'100'),sample(25,'-50'),sample(26,null),sample(29,'0')];
const result = tradeMetrics(trades);
assert.equal(result.averageHoldingPeriodMinutes,11);
assert.equal(result.profitFactor,2);
assert.equal(result.completedTradeCount,3);
assert.equal(result.winRate,33.33);
assert.equal(result.bestTradeCents,'100');
assert.equal(result.worstTradeCents,'-50');
assert.equal(tradeMetrics([]).bestTradeCents,null);
const hour = 3600000;
const points = Array.from({length:169},(_,i)=>({observedAt: i*hour, portfolioValueCents: i===155?'500':'1000'}));
assert.equal(valuationMetrics(points,168*hour).maximumDrawdownPct,50);
assert.equal(valuationMetrics(points,168*hour).volatilityPct,0);
assert.equal(valuationMetrics(points.slice(150),168*hour).volatilityPct,null);
assert.equal(valuationMetrics(points.slice(150),168*hour).maximumDrawdownPct,null);
assert.equal(valuationMetrics(points.slice(150),168*hour).dailyPortfolioChangePct,null);
console.log('Trade, holding time, sampled drawdown and volatility coverage checks passed');
