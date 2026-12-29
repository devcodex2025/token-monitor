import { fetchCategoryLeaders, fetchCoinGeckoCoinList, fetchSolanaTokensMulti } from '@/lib/coingecko';
import { canonicalMintAddress } from '@/lib/portfolioQuotes';
import type { CgTokenResource } from '@/types/coingecko';

export const themes = [
  ['solana-meme-coins', 'Solana Meme'],
  ['decentralized-finance-defi', 'DeFi'],
  ['depin', 'DePIN'],
  ['artificial-intelligence', 'Artificial Intelligence'],
  ['real-world-assets-rwa', 'Real World Assets'],
] as const;
type Registry = { id: string; platforms?: { solana?: string } };
type Batch = Awaited<ReturnType<typeof fetchCategoryLeaders>> & { id: string; title: string };

// Up to five groups of six fit one onchain request, even with no overlap.
export function selectMembers(registry: Registry[], batches: Batch[]) {
  const addresses = new Map(registry.map(coin => [coin.id, coin.platforms?.solana]));
  return batches.map(({ leaders, ...batch }) => {
    const members = new Map<string, { mint: string; name: string; symbol: string }>();
    for (const coin of leaders) {
      const mint = addresses.get(coin.id);
      if (mint && canonicalMintAddress(mint) && !members.has(mint)) {
        members.set(mint, { mint, name: coin.name, symbol: coin.symbol.toUpperCase() });
        if (members.size === 6) break;
      }
    }
    return { ...batch, members: [...members.values()] };
  });
}

function amount(value: unknown) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function total(values: (number | null)[]) {
  const present = values.filter((v): v is number => v !== null);
  return { count: present.length, value: present.length ? present.reduce((sum, n) => sum + n, 0) : null };
}

export function narrativeActivity(groups: ReturnType<typeof selectMembers>, tokens: CgTokenResource[]) {
  const byMint = new Map(tokens.map(t => [t.attributes.address, t.attributes]));
  const memberships = new Map<string, number>();
  for (const group of groups) for (const { mint } of group.members) {
    memberships.set(mint, (memberships.get(mint) ?? 0) + 1);
  }
  const rows = groups.map(group => {
    const members = group.members.map(member => {
      const token = byMint.get(member.mint);
      return {
        ...member, volume: amount(token?.volume_usd?.h24), reserve: amount(token?.total_reserve_in_usd),
        shared: memberships.get(member.mint)! > 1,
      };
    }).sort((a, b) => (b.volume ?? -1) - (a.volume ?? -1));
    return { ...group, members, volume: total(members.map(m => m.volume)), reserve: total(members.map(m => m.reserve)) };
  });
  return {
    rows, unique: memberships.size, shared: [...memberships.values()].filter(n => n > 1).length,
    covered: [...memberships.keys()].filter(mint => amount(byMint.get(mint)?.volume_usd?.h24) !== null).length,
  };
}

export async function loadNarratives() {
  const [registry, results] = await Promise.all([
    fetchCoinGeckoCoinList<Registry>(),
    Promise.all(themes.map(async ([id, title]) => {
      const batch = await fetchCategoryLeaders(id).catch(() => null);
      return { title, batch: batch && { id, title, ...batch } };
    })),
  ]);
  const groups = selectMembers(registry, results.flatMap(r => r.batch ? [r.batch] : []));
  const mints = [...new Set(groups.flatMap(g => g.members.map(m => m.mint)))];
  const market = mints.length ? await fetchSolanaTokensMulti(mints).catch(() => null) : null;
  return {
    ...narrativeActivity(groups, market?.tokens ?? []),
    failed: results.filter(r => !r.batch).map(r => r.title),
    fetchedAt: market?.fetchedAt ?? null,
  };
}
