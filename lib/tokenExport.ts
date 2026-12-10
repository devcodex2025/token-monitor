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
  generatedAt: number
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
  ];
  const values = [
    token.mint,
    token.name,
    token.symbol,
    token.priceUsd,
    token.marketCapUsd,
    token.fdvUsd,
    token.totalReserveInUsd,
    token.volume24hUsd,
    token.netFlow24h.buys,
    token.netFlow24h.sells,
    token.netFlow24h.sentiment,
    dataSource,
    new Date(generatedAt).toISOString(),
  ];

  return `${headers.map(csvCell).join(',')}\r\n${values.map(csvCell).join(',')}\r\n`;
}
