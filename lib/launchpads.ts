import type { CgPoolResource, CgTokenResource } from '@/types/coingecko';
import { canonicalMintAddress } from '@/lib/portfolioQuotes';
import { DEX_INFO } from '@/lib/constants';

// Only direct bonding-curve DEX identifiers. A destination AMM is not proof of origin.
// https://docs.coingecko.com/reference/pool-address
// https://docs.meteora.ag/get-started
export const venues = new Map([
  ['pump-fun', 'Pump.fun'],
  ['raydium-launchlab', 'Raydium LaunchLab'],
  ['meteora-dbc', 'Meteora DBC'],
]);

export const exchanges = new Map([
  ['raydium', 'Raydium'],
  ['raydium-clmm', 'Raydium CLMM'],
  ['pumpswap', 'PumpSwap'],
  ['orca', 'Orca'],
  ['meteora', 'Meteora'],
  ['meteora-damm-v2', 'Meteora DAMM V2'],
  ['meteora-dlmm-pro', 'Meteora DLMM Pro'],
]);

// Branding applies across AMMs and curves, while venue classification stays exact.
export function dexLogo(dex: string) {
  const family = dex.toLowerCase().split(/[-_]/)[0];
  if (dex === 'pump-fun' || dex === 'pumpswap') return DEX_INFO.PUMPFUN.logo;
  if (['meteora', 'raydium', 'orca', 'jupiter', 'bags'].includes(family)) {
    return DEX_INFO[family.toUpperCase()].logo;
  }
}

function solanaMint(id?: string) {
  return id?.startsWith('solana_') ? canonicalMintAddress(id.slice(7)) : null;
}

function nonnegative(value: unknown) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function observedPools(pools: CgPoolResource[]) {
  const seen = new Set<string>();
  return pools.flatMap(pool => {
    const attrs = pool.attributes;
    if (!attrs?.address || seen.has(attrs.address)) return [];
    seen.add(attrs.address);
    const mint = solanaMint(pool.relationships?.base_token?.data?.id);
    const quoteMint = solanaMint(pool.relationships?.quote_token?.data?.id);
    const dex = pool.relationships?.dex?.data?.id ?? '';
    const created = Date.parse(attrs.pool_created_at ?? '');
    return [{
      address: attrs.address, name: attrs.name || attrs.address,
      dex, mint, quoteMint, venue: venues.get(dex) ?? exchanges.get(dex) ?? 'Unclassified',
      created: Number.isFinite(created) ? created : null,
      volume: nonnegative(attrs.volume_usd?.h24),
      reserve: nonnegative(attrs.reserve_in_usd),
    }];
  });
}

type Pool = ReturnType<typeof observedPools>[number];

export function launchGroups(pools: Pool[], tokens: CgTokenResource[], included: CgTokenResource[] = []) {
  const progress = new Map(tokens.map(t => [t.attributes.address, t.attributes.launchpad_details]));
  const images = new Map<string, string>();
  for (const { attributes } of [...included, ...tokens]) {
    const url = attributes?.image_url;
    if (typeof url === 'string' && url.startsWith('https://') && !url.includes('/missing.png')) {
      images.set(attributes.address, url);
    }
  }
  images.set('So11111111111111111111111111111111111111112', '/logos/solana-logomark.png');
  const grouped = new Map<string, Pool[]>();
  for (const pool of pools) {
    if (!grouped.has(pool.venue)) grouped.set(pool.venue, []);
    grouped.get(pool.venue)!.push(pool);
  }
  return Array.from(grouped, ([venue, group]) => {
    const rows = group.sort((a, b) => (b.volume ?? -1) - (a.volume ?? -1)).map(pool => {
      const details = pool.mint && venues.has(pool.dex) ? progress.get(pool.mint) : null;
      const pct = nonnegative(details?.graduation_percentage);
      return {
        baseImage: pool.mint ? images.get(pool.mint) : undefined,
        quoteImage: pool.quoteMint ? images.get(pool.quoteMint) : undefined,
        ...pool, completed: typeof details?.completed === 'boolean' ? details.completed : null,
        graduation: pct !== null && pct <= 100 ? pct : null,
      };
    });
    const measured = rows.flatMap(row => row.volume === null ? [] : [row.volume]);
    return {
      venue, rows, measured: measured.length, logo: dexLogo(rows[0].dex),
      category: venues.has(rows[0].dex) ? 'Launchpads' : exchanges.has(rows[0].dex) ? 'DEXs' : 'Other pools',
      volume: measured.length ? measured.reduce((sum, n) => sum + n, 0) : null,
    };
  }).sort((a, b) => Number(a.venue === 'Unclassified') - Number(b.venue === 'Unclassified') ||
    b.rows.length - a.rows.length);
}
