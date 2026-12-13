import { WalletTokenAuditItem } from '@/types/coingecko';

function csvCell(value: string | number | null): string {
  const rawText = value === null ? '' : String(value);
  const text =
    typeof value === 'string' && /^[\s]*[=+\-@]/.test(rawText)
      ? `'${rawText}`
      : rawText;
  return `"${text.replace(/"/g, '""')}"`;
}

export function buildTokenSnapshotCsv(
  token: WalletTokenAuditItem,
  dataSource: string,
  generatedAt: number,
  times: import('./tokenDisplay').SnapshotTimes = {}
): string {
  const headers = [
    'mint',
    'name',
    'symbol',
    'price_usd',
    'market_cap_usd',
    'fdv_usd',
    'liquidity_usd',
    'volume_24h_usd',
    'buys_24h',
    'sells_24h',
    'flow_sentiment',
    'data_source',
    'generated_at',
    'token_fetched_at',
    'pool_fetched_at',
    'simple_price_fetched_at',
  ];
  const values = [
    token.mint,
    token.name,
    token.symbol,
    token.availability.price ? token.priceUsd : null,
    token.marketCapUsd,
    token.fdvUsd,
    token.availability.reserve ? token.totalReserveInUsd : null,
    token.availability.volume24h ? token.volume24hUsd : null,
    token.availability.flow24h ? token.netFlow24h.buys : null,
    token.availability.flow24h ? token.netFlow24h.sells : null,
    token.netFlow24h.sentiment,
    dataSource,
    new Date(generatedAt).toISOString(),
    ...[times.tokenFetchedAt, times.poolFetchedAt, times.simplePriceFetchedAt].map(time => time ? new Date(time).toISOString() : null),
  ];

  return `${headers.map(csvCell).join(',')}\r\n${values.map(csvCell).join(',')}\r\n`;
}
