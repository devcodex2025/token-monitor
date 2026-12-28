'use client';

import { useEffect, useState } from 'react';
import AssetLogo from '@/components/AssetLogo';

const SOL_MINT = 'So11111111111111111111111111111111111111112';
type PortfolioType = 'stocks' | 'crypto';

/** Resolve images by exact mint in one bounded batch for either portfolio type. */
export function usePortfolioImages(type: PortfolioType, mints: string[]) {
  const [images, setImages] = useState<Record<string, string>>({});
  const key = [...new Set(mints.filter(mint => mint && mint !== SOL_MINT))].slice(0, 90).sort().join(',');
  useEffect(() => {
    setImages({});
    if (!key) return;
    const controller = new AbortController();
    const endpoint = type === 'stocks' ? '/api/stocks?limit=100' : `/api/cg/tokens/multi/${encodeURIComponent(key)}`;
    fetch(endpoint, { signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(payload => {
        if (!payload || controller.signal.aborted) return;
        const next: Record<string, string> = {};
        for (const token of payload.data || []) {
          if (type === 'stocks') {
            if (typeof token.mintAddress === 'string' && typeof token.logoUrl === 'string') next[token.mintAddress] = token.logoUrl;
            continue;
          }
          const { address, image_url } = token.attributes || {};
          if (typeof address === 'string' && typeof image_url === 'string') next[address] = image_url;
        }
        setImages(next);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [key, type]);
  return images;
}

export default function PortfolioAssetLogo({ type, mint, symbol, src, images, size = 28 }: {
  type: PortfolioType; mint?: string; symbol: string; src?: string | null; images: Record<string, string>; size?: number;
}) {
  const image = src || (mint === SOL_MINT && type === 'crypto' ? '/logos/solana-logomark.png' : mint ? images[mint] : null);
  return <AssetLogo src={image} symbol={symbol} size={size} fallback={type === 'stocks' ? `/api/stocks/logo/${encodeURIComponent(symbol)}` : undefined} />;
}
