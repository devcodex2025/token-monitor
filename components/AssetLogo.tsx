'use client';

import { useState } from 'react';
import Image from 'next/image';
import type { TokenizedStock } from '@/types/tokenizedStocks';

export default function AssetLogo({
  src,
  symbol,
  size = 24,
  fallback,
}: {
  src?: string | null;
  symbol: string;
  size?: number;
  fallback?: string;
}) {
  const [failed, setFailed] = useState<string[]>([]);
  const image = [src, fallback].find(
    (url) =>
      url && !failed.includes(url) && (url.startsWith('https://') || url.startsWith('/api/stocks/logo/') || url === '/logos/solana-logomark.png'),
  );
  return image ? (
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
}

export function StockLogo({ asset, size }: { asset: TokenizedStock; size?: number }) {
  return (
    <AssetLogo
      src={asset.logoUrl}
      symbol={asset.tokenTicker}
      size={size}
      fallback={`/api/stocks/logo/${encodeURIComponent(asset.tokenTicker)}`}
    />
  );
}
