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
    <span role="img" aria-label={label} title={label} className="tm-verified-badge">
      <svg aria-hidden="true" viewBox="0 0 12 12" width="11" height="11" fill="none">
        <path d="m2.5 6 2.25 2.25L9.5 3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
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
