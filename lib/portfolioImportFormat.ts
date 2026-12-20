import { parseQuantityUnits, quantityUnitsToString } from './portfolioAccounting';
import type { PortfolioType } from './portfolioDb';

export const MAX_IMPORT_ROWS = 12;
export const MAX_IMPORT_BYTES = 16 * 1024;
const mintPattern = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const symbolPattern = /^[A-Z][A-Z0-9.-]{0,19}$/;

export function parsePortfolioImport(value: unknown, type: PortfolioType) {
  if (!Array.isArray(value) || !value.length || value.length > MAX_IMPORT_ROWS) {
    throw new Error(`Use a JSON array with 1–${MAX_IMPORT_ROWS} assets.`);
  }
  const used = new Set<string>();
  return value.map((entry: unknown, index) => {
    const row = index + 1;
    const data = typeof entry === 'string'
      ? (mintPattern.test(entry.trim()) ? { mint: entry } : { symbol: entry })
      : entry;
    if (!data || typeof data !== 'object' || Array.isArray(data) ||
        Object.keys(data).some((key) => !['symbol', 'mint', 'quantity'].includes(key))) {
      throw new Error(`Row ${row}: use a ticker or mint and an optional quantity.`);
    }
    const { mint, symbol, quantity = '1' } = data as Record<string, unknown>;
    const mintAddress = typeof mint === 'string' ? mint.trim() : '';
    const ticker = typeof symbol === 'string' ? symbol.trim().toUpperCase() : '';
    const validMint = symbol === undefined && mintPattern.test(mintAddress);
    const validSymbol = mint === undefined && type === 'stocks' && symbolPattern.test(ticker);
    if (!validMint && !validSymbol) {
      throw new Error(`Row ${row}: enter ${type === 'stocks' ? 'one stock ticker or Solana mint' : 'a Solana token mint'}.`);
    }
    const units = typeof quantity === 'string' || typeof quantity === 'number' ? parseQuantityUnits(quantity) : null;
    if (!units || units <= 0n) throw new Error(`Row ${row}: enter a positive quantity with up to eight decimal places.`);
    const key = validMint ? mintAddress : ticker;
    if (used.has(key)) throw new Error(`Row ${row}: duplicate asset.`);
    used.add(key);
    return validMint
      ? { mint: mintAddress, quantity: quantityUnitsToString(units) }
      : { symbol: ticker, quantity: quantityUnitsToString(units) };
  });
}
