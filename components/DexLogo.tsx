'use client';

import { useState } from 'react';
import Image from 'next/image';
import { DEX_INFO } from '@/lib/constants';

export function DexLogo({ dexName, dexLogo, size = 16 }: { dexName: string; dexLogo?: string | null; size?: number }) {
  const [failed, setFailed] = useState(false);
  const info = DEX_INFO[dexName.toUpperCase()] ?? Object.values(DEX_INFO).find((i) => i.name === dexName);
  const displayName = info?.name || dexName.replace(/_/g, ' ');
  const src = dexLogo ?? info?.logo;
  if (src && !failed) {
    return src.startsWith('/') ? (
      <Image
        src={src}
        alt={displayName}
        width={size}
        height={size}
        loading="lazy"
        className="shrink-0 rounded object-contain"
        style={{ width: size, height: size }}
        onError={() => setFailed(true)}
      />
    ) : (
      <img
        src={src}
        alt={displayName}
        width={size}
        height={size}
        loading="lazy"
        referrerPolicy="no-referrer"
        className="shrink-0 rounded object-contain"
        style={{ width: size, height: size }}
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <span
      aria-hidden
      className="inline-grid shrink-0 place-items-center rounded bg-terminal-tint text-terminal-link"
      style={{ width: size, height: size, fontSize: Math.max(8, size * 0.55) }}
    >
      ⚡
    </span>
  );
}
