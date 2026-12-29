'use client';

import { useEffect, useState } from 'react';

type Kind = 'crypto' | 'stocks';
const directories = new Map<Kind, Promise<Set<string>>>();

function directory(type: Kind) {
  const existing = directories.get(type);
  if (existing) return existing;
  const pending = fetch('/api/verified-mints?type=' + type)
    .then(async response => {
      if (!response.ok) throw new Error('Directory unavailable');
      const mints = await response.json();
      return new Set<string>(Array.isArray(mints) ? mints : []);
    })
    .catch(() => new Set<string>());
  directories.set(type, pending);
  setTimeout(() => directories.delete(type), 120000);
  return pending;
}

export function VerifiedBadge({ type }: { type: Kind }) {
  const label = type === 'stocks' ? 'Verified stock or ETF mint' : 'Token mint verified by Jupiter';
  return (
    <span role="img" aria-label={label} title={label}
      className="inline-flex shrink-0 align-middle rounded-full bg-blue-600 text-white" style={{ width: 15, height: 15 }}>
      <svg aria-hidden="true" viewBox="0 0 16 16" width="15" height="15" fill="none">
        <path d="m4 8 2.6 2.6L12 5.3" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

export default function MintBadge({ mint, type = 'crypto' }: { mint: string; type?: Kind }) {
  const [data, setData] = useState<{ type: Kind; mints: Set<string> }>();
  useEffect(() => {
    let active = true;
    directory(type).then(mints => { if (active) setData({ type, mints }); });
    return () => { active = false; };
  }, [type]);
  return data?.type === type && data.mints.has(mint) ? <VerifiedBadge type={type} /> : null;
}
