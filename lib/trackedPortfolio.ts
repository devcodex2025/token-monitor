import { NATIVE_MINT } from '@solana/spl-token';
import { fetchSolanaTokensMulti } from './coingecko';
import { scanSolanaWalletBalances } from './walletAudit';
import type { TrackedPortfolio } from '@/types/trackedPortfolio';
import type { CgTokenResource } from '@/types/coingecko';

const SOL_MINT = NATIVE_MINT.toBase58();
const MAX_POSITIONS = 250;
const MAX_QUOTES = 90;

export async function loadTrackedPortfolio(wallet: string): Promise<TrackedPortfolio> {
  const { holdings, nativeSol, fetchedAt } = await scanSolanaWalletBalances(wallet);
  const native = nativeSol > 0 ? [{ mint: null, amount: nativeSol }] : [];
  const orderedHoldings = [
    ...holdings.filter(({ decimals }) => decimals > 0),
    ...holdings.filter(({ decimals }) => decimals === 0),
  ];
  const tracked = [
    ...native,
    ...orderedHoldings.slice(0, MAX_POSITIONS - native.length).map((token) => ({ mint: token.mint, amount: token.uiAmount })),
  ];
  const quoteMints = Array.from(new Set(tracked.map(({ mint }) => mint ?? SOL_MINT)));
  const quotes = quoteMints.slice(0, MAX_QUOTES);
  const requests = [];
  for (let start = 0; start < quotes.length; start += 30) {
    requests.push(fetchSolanaTokensMulti(quotes.slice(start, start + 30)));
  }
  const results = await Promise.allSettled(requests);
  const market = new Map<string, { attributes: CgTokenResource['attributes']; fetchedAt: number | null }>();
  for (const result of results) {
    if (result.status !== 'fulfilled') continue;
    const { tokens, fetchedAt } = result.value;
    for (const token of tokens) {
      if (token.attributes?.address) market.set(token.attributes.address, { attributes: token.attributes, fetchedAt });
    }
  }
  let quotesUpdatedAt: number | null = null;
  const positions = tracked.map(({ mint, amount }) => {
    const marketQuote = market.get(mint ?? SOL_MINT);
    const attrs = marketQuote?.attributes;
    const quote = Number(attrs?.price_usd);
    const priceUsd = Number.isFinite(quote) && quote > 0 && Number.isFinite(quote * amount) ? quote : null;
    if (priceUsd !== null && marketQuote?.fetchedAt != null) {
      quotesUpdatedAt = Math.min(quotesUpdatedAt ?? marketQuote.fetchedAt, marketQuote.fetchedAt);
    }
    return {
      mint,
      name: mint ? attrs?.name || null : 'Solana',
      symbol: mint ? attrs?.symbol || null : 'SOL',
      amount, priceUsd, valueUsd: priceUsd === null ? null : priceUsd * amount,
    };
  }).sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1));
  const priced = positions.filter(({ valueUsd }) => valueUsd !== null);
  return {
    positions,
    positionCount: holdings.length + native.length,
    balanceUpdatedAt: fetchedAt,
    quotesUpdatedAt,
    pricedCount: priced.length,
    quoteLimit: MAX_QUOTES,
    quoteCoverageLimited: quoteMints.length > MAX_QUOTES,
    pricedValueUsd: priced.length ? priced.reduce((total, position) => total + (position.valueUsd ?? 0), 0) : null,
    quotesUnavailable: results.some((result) => result.status === 'rejected'),
  };
}
