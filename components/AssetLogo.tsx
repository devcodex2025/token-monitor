'use client';

import { useState } from 'react';
import MintBadge, { VerifiedBadge } from './MintBadge';
import Image from 'next/image';
import type { TokenizedStock } from '@/types/tokenizedStocks';

export default function AssetLogo({
  src,
  symbol,
  size = 24,
  fallback,
  mint,
  type = 'crypto',
  verified,
}: {
  src?: string | null;
  symbol: string;
  size?: number;
  fallback?: string;
  mint?: string;
  type?: 'stocks' | 'crypto';
  verified?: boolean;
}) {
  const [failed, setFailed] = useState<string[]>([]);
  const image = [src, fallback].find(
    (url) =>
      url && !failed.includes(url) && (url.startsWith('https://') || url.startsWith('/api/stocks/logo/') || url === '/logos/solana-logomark.png'),
  );
  const logo = image ? (
    image.startsWith('/') ? (
      <Image
        src={image}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        unoptimized={image.startsWith('/api/stocks/logo/')}
        className="inline-block shrink-0 rounded-full object-contain align-middle"
        style={{ width: size, height: size }}
        onError={() => setFailed((old) => [...old, image])}
      />
    ) : (
      <img
        src={image}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        referrerPolicy="no-referrer"
        className="inline-block shrink-0 rounded-full object-contain align-middle"
        style={{ width: size, height: size }}
        onError={() => setFailed((old) => [...old, image])}
      />
    )
  ) : (
    <span
      aria-hidden
      className="inline-grid shrink-0 place-items-center rounded-full bg-terminal-tint align-middle text-terminal-link"
      style={{ width: size, height: size, fontSize: size * 0.38 }}
    >
      {symbol.slice(0, 2)}
    </span>
  );
  if (!mint && !verified) return logo;
  return (
    <span className="relative inline-flex shrink-0 align-middle">
      {logo}
      <span className="absolute -bottom-1 -right-1 flex rounded-full ring-1 ring-terminal-panel">
        {verified ? <VerifiedBadge type={type} /> : mint && <MintBadge type={type} mint={mint} />}
      </span>
    </span>
  );
}

export function StockLogo({ asset, size }: { asset: TokenizedStock; size?: number }) {
  return (
    <AssetLogo
      type="stocks"
      verified={asset.verificationStatus === 'verified'}
      src={asset.logoUrl}
      symbol={asset.tokenTicker}
      size={size}
      fallback={`/api/stocks/logo/${encodeURIComponent(asset.tokenTicker)}`}
    />
  );
}
