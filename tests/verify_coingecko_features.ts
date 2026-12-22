import assert from 'node:assert/strict';
import {
  clearCoinGeckoCache,
  getCachedValue,
  resolveCoinGeckoConfig,
  setCachedValue,
} from '../lib/coingecko';
import {
  computeVolumeAccelerationFromCandles,
  scorePoolAccumulation,
} from '../lib/accumulationRadar';
import { evaluateTokenAudit, paginateWalletHoldings } from '../lib/walletAudit';
import { calculatePriceDivergencePct } from '../lib/crossDex';
import { detectMarketEvents } from '../lib/marketEvents';
import { buildTokenSnapshotCsv } from '../lib/tokenExport';
import { CgOhlcvTuple, CgPoolResource, CgTokenResource } from '../types/coingecko';

function runCoinGeckoConfigAndCacheTests() {
  const prevApiKey = process.env.COINGECKO_API_KEY;
  const prevProKey = process.env.COINGECKO_PRO_API_KEY;
  const prevDemoKey = process.env.COINGECKO_DEMO_API_KEY;
  const prevPlan = process.env.COINGECKO_API_PLAN;

  try {
    delete process.env.COINGECKO_PRO_API_KEY;
    delete process.env.COINGECKO_DEMO_API_KEY;

    process.env.COINGECKO_API_KEY = 'CG-test-pro-key';
    process.env.COINGECKO_API_PLAN = 'pro';
    const proCfg = resolveCoinGeckoConfig();
    assert.equal(proCfg.dataSource, 'coingecko-pro');
    assert.equal(proCfg.onchainBaseUrl, 'https://pro-api.coingecko.com/api/v3/onchain');
    assert.equal(proCfg.headers['x-cg-pro-api-key'], 'CG-test-pro-key');

    process.env.COINGECKO_API_PLAN = 'demo';
    const demoCfg = resolveCoinGeckoConfig();
    assert.equal(demoCfg.dataSource, 'coingecko-demo');
    assert.equal(demoCfg.onchainBaseUrl, 'https://api.coingecko.com/api/v3/onchain');
    assert.equal(demoCfg.headers['x-cg-demo-api-key'], 'CG-test-pro-key');

    clearCoinGeckoCache();
    setCachedValue('test:key', { ok: true }, 5000);
    const hit = getCachedValue<{ ok: boolean }>('test:key');
    assert.ok(hit && hit.value.ok === true);

    clearCoinGeckoCache();
    for (let index = 0; index < 300; index++) setCachedValue(`bound:${index}`, index, 5000);
    assert.equal(getCachedValue('bound:0')?.value, 0);
    setCachedValue('bound:300', 300, 5000);
    assert.equal(getCachedValue('bound:1'), null, 'least recently used cache entry is evicted');
    assert.equal(getCachedValue('bound:0')?.value, 0);
    setCachedValue('test:expired', { ok: false }, -10);
    assert.equal(getCachedValue('test:expired'), null);
  } finally {
    if (prevApiKey === undefined) delete process.env.COINGECKO_API_KEY;
    else process.env.COINGECKO_API_KEY = prevApiKey;
    if (prevProKey === undefined) delete process.env.COINGECKO_PRO_API_KEY;
    else process.env.COINGECKO_PRO_API_KEY = prevProKey;
    if (prevDemoKey === undefined) delete process.env.COINGECKO_DEMO_API_KEY;
    else process.env.COINGECKO_DEMO_API_KEY = prevDemoKey;
    if (prevPlan === undefined) delete process.env.COINGECKO_API_PLAN;
    else process.env.COINGECKO_API_PLAN = prevPlan;
  }
}

function make12HourCandles(prevVol: number, recentVol: number): CgOhlcvTuple[] {
  const baseTs = 1700000000;
  const candles: CgOhlcvTuple[] = [];
  for (let i = 0; i < 12; i++) {
    const vol = i < 9 ? prevVol : recentVol;
    candles.push([baseTs + i * 3600, 0.01, 0.011, 0.0095, 0.0105, vol]);
  }
  // Reverse to verify chronological sorting inside helper
  return candles.reverse();
}

function makePool(overrides: Partial<CgPoolResource['attributes']> = {}): CgPoolResource {
  return {
    id: 'solana_PoolAddr1111111111111111111111111111111',
    type: 'pool',
    attributes: {
      address: 'PoolAddr1111111111111111111111111111111',
      name: 'GEM / SOL',
      pool_created_at: new Date(Date.now() - 12 * 3600 * 1000).toISOString(),
      base_token_price_usd: '0.0105',
      fdv_usd: '250000',
      reserve_in_usd: '85000',
      price_change_percentage: {
        h1: '3.2',
        h6: '8.5',
        h24: '14.0',
      },
      volume_usd: {
        h1: '18000',
        h6: '60000',
        h24: '120000',
      },
      transactions: {
        h1: { buys: 95, sells: 40, buyers: 62, sellers: 29 },
        h6: { buys: 310, sells: 180, buyers: 175, sellers: 95 },
        h24: { buys: 700, sells: 450, buyers: 350, sellers: 260 },
      },
      ...overrides,
    },
    relationships: {
      base_token: { data: { id: 'solana_TokenMint11111111111111111111111111111', type: 'token' } },
      dex: { data: { id: 'raydium', type: 'dex' } },
    },
  };
}

function runAccumulationRadarTests() {
  // 1. Volume acceleration helper
  const candles = make12HourCandles(1000, 2600);
  const volStats = computeVolumeAccelerationFromCandles(candles);
  assert.equal(volStats.candleCount, 12);
  assert.equal(volStats.avgHourlyVolPrev9h, 1000);
  assert.equal(volStats.avgHourlyVolLast3h, 2600);
  assert.ok(Math.abs(volStats.volumeAccelerationRatio - 2.6) < 1e-6);

  const missing = scorePoolAccumulation({ pool: makePool({ price_change_percentage: undefined, volume_usd: undefined, transactions: undefined }), candles: [], source: 'new_pools' });
  assert.equal(missing.metrics.availability.priceDrift6h, false);
  assert.equal(missing.metrics.availability.volume24h, false);
  assert.equal(missing.criteria.lowPriceDrift, false);
  assert.equal(missing.criteria.liquiditySafety, false);
  assert.equal(missing.scoreBreakdown.priceStabilityScore, 0);
  assert.equal(missing.passedAllCriteria, false);
  const gapped = [...candles];
  gapped[4] = [gapped[4][0] - 3600, ...gapped[4].slice(1)] as CgOhlcvTuple;
  assert.equal(computeVolumeAccelerationFromCandles(gapped).complete, false);
  assert.equal(scorePoolAccumulation({ pool: makePool(), candles: gapped, source: 'new_pools' }).criteria.volumeAcceleration, false);

  // 2. Strong Accumulation passing all 4 criteria
  const strongResult = scorePoolAccumulation({
    pool: makePool(),
    candles,
    source: 'new_pools',
  });
  assert.equal(strongResult.passedAllCriteria, true);
  assert.equal(strongResult.criteria.buyPressure, true);
  assert.equal(strongResult.criteria.volumeAcceleration, true);
  assert.equal(strongResult.criteria.lowPriceDrift, true);
  assert.equal(strongResult.criteria.liquiditySafety, true);
  assert.ok(strongResult.accumulationScore >= 80, `Expected >=80, got ${strongResult.accumulationScore}`);
  assert.equal(strongResult.tier, 'Strong Accumulation');
  assert.equal(strongResult.stage, 'strict');
  const narrowPool = makePool();
  narrowPool.attributes.transactions!.h1!.buyers = 2;
  const narrow = scorePoolAccumulation({ pool: narrowPool, candles, source: 'new_pools' });
  assert.ok(narrow.accumulationScore < strongResult.accumulationScore);
  assert.equal(narrow.buysPerBuyer1h, 47.5);
  const unknown = scorePoolAccumulation({ pool: makePool({ base_token_price_usd: null }), candles, source: 'new_pools' });
  assert.equal(unknown.stage, 'incomplete');
  assert.equal(unknown.passedAllCriteria, false);

  // 3. Reject already pumped token (+140% in 6h)
  const pumpedResult = scorePoolAccumulation({
    pool: makePool({ price_change_percentage: { h6: '140' } }),
    candles,
    source: 'trending_pools',
  });
  assert.equal(pumpedResult.criteria.lowPriceDrift, false);
  assert.equal(pumpedResult.passedAllCriteria, false);
  assert.equal(pumpedResult.stage, 'expanded');

  // 4. Reject wash trading (24h volume >= 15x reserve)
  const washResult = scorePoolAccumulation({
    pool: makePool({
      reserve_in_usd: '20000',
      volume_usd: { h24: '350000' }, // 17.5x
    }),
    candles,
    source: 'new_pools',
  });
  assert.equal(washResult.criteria.liquiditySafety, false);
  assert.equal(washResult.passedAllCriteria, false);

  const detectedEvents = detectMarketEvents([strongResult, pumpedResult], 123);
  assert.ok(detectedEvents.some((event) => event.type === 'strong_accumulation'));
  assert.ok(detectedEvents.some((event) => event.type === 'volume_acceleration'));
  assert.ok(detectedEvents.some((event) => event.type === 'price_extension'));
  assert.ok(detectedEvents.every((event) => event.observedAt === 123));
}

function runWalletAuditTests() {
  const holdings = Array.from({ length: 121 }, (_, index) => ({ mint: `mint-${index}`, rawAmount: '1', decimals: 0, uiAmount: 1, program: 'spl-token' as const }));
  const first = paginateWalletHoldings(holdings, 0);
  const second = paginateWalletHoldings(holdings, first.nextOffset!);
  const third = paginateWalletHoldings(holdings, second.nextOffset!);
  assert.deepEqual([first.items.length, second.items.length, third.items.length], [60, 60, 1]);
  assert.equal(third.nextOffset, null);
  assert.equal(new Set([...first.items, ...second.items, ...third.items].map((item) => item.mint)).size, 121);
  const nowMs = Date.now();
  const cgToken: CgTokenResource = {
    id: 'solana_MintAAA',
    type: 'token',
    attributes: {
      address: 'MintAAA',
      name: 'Alpha Gem',
      symbol: 'ALPHA',
      decimals: 6,
      price_usd: '1.0',
      total_reserve_in_usd: '40000',
      fdv_usd: '1000000',
      coingecko_coin_id: 'alpha-gem',
      launchpad_details: {
        completed: true,
        migrated_destination_pool_address: 'PoolNewAMM',
      },
    },
  };

  const pools: CgPoolResource[] = [
    {
      id: 'solana_PoolNewAMM',
      type: 'pool',
      attributes: {
        address: 'PoolNewAMM',
        name: 'ALPHA / SOL',
        pool_created_at: new Date(nowMs - 10 * 3600 * 1000).toISOString(), // 10h ago -> New Pool Alert
        reserve_in_usd: '30000',
        base_token_price_usd: '1.05',
        volume_usd: { h24: '90000' },
        price_change_percentage: { h24: '12' },
        transactions: {
          h24: { buys: 400, sells: 150, buyers: 210, sellers: 90 },
        },
      },
      relationships: {
        dex: { data: { id: 'raydium', type: 'dex' } },
        base_token: { data: { id: 'solana_MintAAA', type: 'token' } },
      },
    },
    {
      id: 'solana_PoolOld',
      type: 'pool',
      attributes: {
        address: 'PoolOld',
        name: 'ALPHA / USDC',
        pool_created_at: new Date(nowMs - 20 * 24 * 3600 * 1000).toISOString(),
        reserve_in_usd: '10000',
        base_token_price_usd: '1.00',
        volume_usd: { h24: '5000' },
        price_change_percentage: { h24: '2' },
        transactions: {
          h24: { buys: 50, sells: 20, buyers: 30, sellers: 15 },
        },
      },
      relationships: {
        dex: { data: { id: 'orca', type: 'dex' } },
        base_token: { data: { id: 'solana_MintAAA', type: 'token' } },
      },
    },
  ];

  const dexesById = new Map([
    ['raydium', { attributes: { name: 'Raydium' } }],
    ['orca', { attributes: { name: 'Orca' } }],
  ]);

  // High slippage case: 1,500 USD in a 30,000 USD primary pool => 5.0% (>= 2%)
  const highRiskAudit = evaluateTokenAudit({
    holding: {
      mint: 'MintAAA',
      rawAmount: '1500000000',
      decimals: 6,
      uiAmount: 1500,
      program: 'spl-token',
    },
    cgToken,
    poolsRaw: pools,
    dexesById,
    simplePriceUsd: 1.0,
    previousSnapshot: {
      mint: 'MintAAA',
      totalReserveInUsd: 20000,
      primaryPoolAddress: 'PoolOld',
      pools: [{ poolAddress: 'PoolOld', reserveInUsd: 20000, dexName: 'Orca' }],
      updatedAt: nowMs - 3600 * 1000,
    },
    nowMs,
  });

  assert.equal(highRiskAudit.slippageRisk, 'HIGH');
  assert.ok(highRiskAudit.positionShareOfPoolPct! >= 4.9);
  assert.equal(highRiskAudit.coingeckoListed, true);
  assert.equal(highRiskAudit.migration.hasNewPoolAlert, true);
  assert.equal(highRiskAudit.migration.hasLiquidityMigration, true);
  assert.equal(highRiskAudit.netFlow24h.sentiment, 'Accumulating');
  assert.deepEqual(highRiskAudit.migration.dexes, ['Raydium', 'Orca']);
  assert.equal(highRiskAudit.riskScore, 90);
  assert.equal(highRiskAudit.riskScoreBreakdown.liquidity, 45);
  const csv = buildTokenSnapshotCsv(
    { ...highRiskAudit, name: 'Alpha, "Gem"', symbol: '=HYPERLINK("https://x","x")' },
    'geckoterminal-public',
    nowMs
  );
  assert.ok(csv.includes('"Alpha, ""Gem"""'));
  assert.ok(csv.includes(`"'=HYPERLINK(""https://x"",""x"")"`));
  assert.ok(csv.endsWith('\r\n'));
  assert.equal(highRiskAudit.pools[0].priceUsd, 1.05);

  const quoteSide = evaluateTokenAudit({
    holding: { mint: 'MintAAA', rawAmount: '1', decimals: 6, uiAmount: 1, program: 'spl-token' },
    cgToken, poolsRaw: [{ ...pools[0], relationships: { ...pools[0].relationships,
      base_token: { data: { id: 'solana_OtherMint', type: 'token' } },
      quote_token: { data: { id: 'solana_MintAAA', type: 'token' } } },
      attributes: { ...pools[0].attributes, quote_token_price_usd: '2.00' } }], dexesById, simplePriceUsd: 1, nowMs,
  });
  assert.equal(quoteSide.pools[0].priceUsd, 2);
  assert.equal(quoteSide.pools[0].buys24h, 150, 'base-token sells are quote-token buys');
  assert.equal(quoteSide.pools[0].sells24h, 400);
  assert.equal(quoteSide.pools[0].availability.priceChange24h, false);
  const missingAudit = evaluateTokenAudit({ holding: { mint: 'Unknown', rawAmount: '1', decimals: 6, uiAmount: 1, program: 'spl-token' }, poolsRaw: [], dexesById, simplePriceUsd: null, nowMs });
  assert.equal(missingAudit.availability.price, false);
  assert.equal(missingAudit.availability.flow24h, false);
  assert.equal(missingAudit.netFlow24h.sentiment, 'Unavailable');
  assert.equal(missingAudit.slippageRisk, 'UNKNOWN');
  assert.ok(buildTokenSnapshotCsv(missingAudit, 'test', nowMs).includes('"Unavailable"'));

  // Low slippage case: 50 USD in a 30,000 USD pool => 0.167%
  const lowRiskAudit = evaluateTokenAudit({
    holding: {
      mint: 'MintAAA',
      rawAmount: '50000000',
      decimals: 6,
      uiAmount: 50,
      program: 'token-2022',
    },
    cgToken,
    poolsRaw: pools,
    dexesById,
    simplePriceUsd: 1.0,
    nowMs,
  });
  assert.equal(lowRiskAudit.slippageRisk, 'LOW');
  assert.equal(lowRiskAudit.riskScore, 40);
}

function runCrossDexTests() {
  assert.ok(Math.abs((calculatePriceDivergencePct(1.05, 1) ?? 0) - 5) < 1e-10);
  assert.equal(calculatePriceDivergencePct(0, 1), null);
  assert.equal(calculatePriceDivergencePct(1, Number.NaN), null);
}

runCoinGeckoConfigAndCacheTests();
runAccumulationRadarTests();
runWalletAuditTests();
runCrossDexTests();
console.log('All CoinGecko Accumulation Radar & Wallet Audit unit tests passed!');
