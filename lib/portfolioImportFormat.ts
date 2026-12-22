import {
  grossValueCentsFromPriceUnits, MAX_QUANTITY_UNITS, parseQuantityUnits, parseUsdToCents,
  PRICE_UNITS_PER_CENT, priceUnitsToUsdString, QUANTITY_SCALE, quantityUnitsToString,
} from './portfolioAccounting';
import type { PortfolioType } from './portfolioDb';

export const MAX_IMPORT_ROWS = 50;
export const MAX_IMPORT_BYTES = 16 * 1024;
export const MAX_IMPORT_CONFIRM_BYTES = 64 * 1024;
export const DEFAULT_IMPORT_BUDGET_USD = '1000';
export const FULL_WEIGHT = 100n * QUANTITY_SCALE;
const mintPattern = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const symbolPattern = /^[A-Z0-9][A-Z0-9.-]{0,19}$/;

function requireRows(value: unknown): unknown[] {
  if (!Array.isArray(value) || !value.length || value.length > MAX_IMPORT_ROWS) {
    throw new Error(`Use a JSON array with 1–${MAX_IMPORT_ROWS} assets.`);
  }
  return value;
}

export function parsePortfolioImport(value: unknown, type: PortfolioType) {
  const used = new Set<string>();
  return requireRows(value).map((entry, index) => {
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
    const asset = validMint ? { mint: mintAddress } : { symbol: ticker };
    return { ...asset, quantity: quantityUnitsToString(units) };
  });
}

export interface ImportRowIssue {
  row: number;
  mint?: string;
  message: string;
}

export function inspectWeightedImport(value: unknown) {
  const used = new Set<string>();
  const issues: ImportRowIssue[] = [];
  const rows: Array<{ row: number; mint: string; weight: string }> = [];
  let totalWeight = 0n;
  requireRows(value).forEach((entry, index) => {
    const row = index + 1;
    const object = entry && typeof entry === 'object' && !Array.isArray(entry) ? entry as Record<string, unknown> : null;
    const { mint, weight } = object ?? {};
    const address = typeof mint === 'string' ? mint.trim() : '';
    const units = typeof weight === 'string' || typeof weight === 'number' ? parseQuantityUnits(weight) : null;
    if (units && units <= FULL_WEIGHT) totalWeight += units;
    const message = !object || Object.keys(object).some(key => key !== 'mint' && key !== 'weight')
      ? 'Use only mint (the Solana token address) and weight (a percentage).'
      : !mintPattern.test(address) ? 'Mint must be a Solana token address.'
      : !units || units > FULL_WEIGHT ? 'Enter a positive weight up to 100% with up to eight decimal places.'
      : used.has(address) ? 'Duplicate asset.' : null;
    if (message || !units) {
      issues.push({ row, mint: mintPattern.test(address) ? address : undefined, message: message ?? 'Enter a positive weight.' });
      return;
    }
    used.add(address);
    rows.push({ row, mint: address, weight: quantityUnitsToString(units) });
  });
  return { rows, issues, totalWeight };
}

export function parseWeightedImport(value: unknown) {
  const { rows, issues } = inspectWeightedImport(value);
  const first = issues[0];
  if (first) throw new Error(`Row ${first.row}: ${first.message[0].toLowerCase()}${first.message.slice(1)}`);
  return rows.map(({ mint, weight }) => ({ mint, weight }));
}

export type WeightedImportRow = ReturnType<typeof parseWeightedImport>[number];

export function sumImportWeight(rows: WeightedImportRow[]) {
  return rows.reduce((sum, { weight }) => sum + parseQuantityUnits(weight)!, 0n);
}

export function parseImportBudget(value: unknown) {
  const cents = typeof value === 'string' || typeof value === 'number' ? parseUsdToCents(value) : null;
  return cents !== null && cents > 0n && cents <= 100_000_000n ? cents : null;
}

export function allocatedUsd(budgetCents: bigint, weightUnits: bigint) {
  return priceUnitsToUsdString(budgetCents * weightUnits);
}

export function calculateImportAllocation(budgetCents: bigint, weight: string, priceUnits: bigint) {
  const weightUnits = parseQuantityUnits(weight);
  if (!weightUnits || priceUnits <= 0n) return null;
  // One cent times 10^-8 percentage points equals 10^-12 USD.
  const targetPriceUnits = budgetCents * weightUnits;
  const quantity = targetPriceUnits * QUANTITY_SCALE / priceUnits;
  if (quantity <= 0n || quantity > MAX_QUANTITY_UNITS) return null;
  const targetCents = targetPriceUnits / PRICE_UNITS_PER_CENT;
  const roundedCents = grossValueCentsFromPriceUnits(quantity, priceUnits);
  // A whole-cent target can settle at that cent. A fractional-cent target must never debit above it.
  const roundGrossDown = roundedCents > targetCents;
  const debitCents = roundGrossDown ? grossValueCentsFromPriceUnits(quantity, priceUnits, 'down') : roundedCents;
  if (debitCents <= 0n) return null;
  return { quantity, debitCents, roundGrossDown };
}

export interface AllocationPreview {
  rows: Array<{
    mint: string;
    symbol: string;
    weight: string;
    priceUsd: string;
    allocatedUsd: string;
    quantity: string;
  }>;
  totalWeight: string;
  importableWeight: string;
  remainingUsd: string;
  excluded: ImportRowIssue[];
  expiresAt: number | null;
  previewToken: string | null;
}
