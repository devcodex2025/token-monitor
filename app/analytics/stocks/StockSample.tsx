import axios from 'axios';
import type { ComponentType } from 'react';
import { DataIssue, utc } from '@/components/AnalyticsView';
import { stockChoices } from '@/lib/tokenizedStocks';
import { fetchSolanaTokenPools, fetchStockBars } from '@/lib/coingecko';
import { matchingPool } from '@/lib/tokenLifecycle';
import { closedBars, type Bar } from '@/lib/stockSessions';

export type StockSeries = { bars: Bar[]; ticker: string; symbol: string };

async function load(mint: string) {
  const pools = await fetchSolanaTokenPools(mint);
  const pool = matchingPool(pools.data, mint, Date.now() - 7 * 86400000);
  if (!pool) return null;
  const { data, fetchedAt } = await fetchStockBars(pool.attributes.address, mint);
  const candles = data.data?.attributes?.ohlcv_list;
  if (!Array.isArray(candles)) throw new Error('Missing candles');
  return { pool: pool.attributes, bars: closedBars(candles, Date.now()), fetchedAt };
}

export default async function StockSample({ mint, View }: { mint?: string; View: ComponentType<StockSeries> }) {
  const catalog = await stockChoices().catch(() => null);
  if (!catalog?.length) return <DataIssue>No verified assets could be loaded. <a className="text-terminal-link" href="">Retry</a></DataIssue>;
  const assets = [...catalog].sort((a,b) => a.tokenTicker.localeCompare(b.tokenTicker));
  const selected = assets.find(a => mint ? a.mintAddress === mint : a.tokenTicker === 'NVDAX') ?? (!mint ? assets[0] : null);
  const result = selected ? await load(selected.mintAddress).catch(error =>
    axios.isAxiosError(error) && error.response?.status === 429 ? 'limited' as const : undefined) : null;
  return (
    <>
      <form className="flex flex-wrap items-end gap-3 text-sm">
        <label className="min-w-0 flex-auto">Verified xStock
          <select className="terminal-input mt-1 block w-full" defaultValue={selected?.mintAddress} name="mint">
            {assets.map(asset => <option key={asset.mintAddress} value={asset.mintAddress}>{asset.tokenTicker} · {asset.companyName}</option>)}
          </select>
        </label>
        <button className="terminal-button-primary">Load week</button>
      </form>
      {!selected ? <DataIssue>Select a verified mint from the list.</DataIssue> :
        result === 'limited' ? <DataIssue>Market data provider rate limit reached. Wait a minute and select Load week again.</DataIssue> :
        !result?.bars.length ? <DataIssue>{result === undefined ? 'Could not load the pool. Retry shortly.' : 'No traded intervals for this mint. Select another asset.'}</DataIssue> :
        <>
          <View key={selected.mintAddress} bars={result.bars} ticker={selected.underlyingTicker} symbol={selected.tokenTicker} />
          <footer className="space-y-1 text-xs leading-5 text-terminal-muted">
            <p>CoinGecko / GeckoTerminal · <a className="text-terminal-link" href={'https://www.geckoterminal.com/solana/pools/' + result.pool.address}>{result.pool.name} ↗</a> · fetched {utc(result.fetchedAt)} · {result.bars.length}/672 traded 15-minute candles</p>
            <p>Seven rolling days. Prices are historical interval closes in USD. Missing intervals are never filled. <a className="text-terminal-link" href="https://www.nyse.com/trade/hours-calendars">NYSE core calendar ↗</a> for 2026–28 includes scheduled holidays and shortened days. Unscheduled halts are outside coverage.</p>
          </footer>
        </>}
    </>
  );
}
