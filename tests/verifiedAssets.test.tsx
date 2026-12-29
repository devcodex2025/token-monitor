import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { StockLogo } from '../components/AssetLogo';
import { VerifiedBadge } from '../components/MintBadge';
import { verifiedTokenMints } from '../lib/verifiedTokenMints';
import type { TokenizedStock } from '../types/tokenizedStocks';

test('only a verified mint qualifies, even with identical tickers', () => {
  const id = 'So11111111111111111111111111111111111111112';
  const mints = verifiedTokenMints([
    { id, symbol: 'SOL', isVerified: true },
    { id: id.toLowerCase(), symbol: 'SOL', isVerified: false },
    { id: id.toLowerCase(), symbol: 'SOL', isVerified: 'true' },
    { id: id.toLowerCase(), coingecko_coin_id: 'solana' },
    { isVerified: true },
    null,
  ]);
  assert.deepEqual(mints, [id]);
  assert.throws(() => verifiedTokenMints({ error: 'unavailable' }));
});

test('stock badges require explicit verification, independent of the ticker', () => {
  for (const verificationStatus of ['verified', 'excluded', 'unverified', undefined]) {
    const asset = { tokenTicker: 'TEST', logoUrl: 'https://example.com/logo.png', verificationStatus } as TokenizedStock;
    const html = renderToStaticMarkup(<StockLogo asset={asset} />);
    assert.equal(html.includes('aria-label="Verified stock or ETF mint"'), verificationStatus === 'verified');
  }
});

test('token badge names the verification source for screen readers and hover', () => {
  const html = renderToStaticMarkup(<VerifiedBadge type="crypto" />);
  assert.match(html, /aria-label="Token mint verified by Jupiter"/);
  assert.match(html, /title="Token mint verified by Jupiter"/);
});
