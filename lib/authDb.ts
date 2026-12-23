import { limits, PlanLimit } from './entitlements';
import { postgres } from '@/lib/postgres';
import crypto from 'node:crypto';

export interface AuthUser {
  id: string;
  provider: 'google' | 'solana';
  providerSubject: string;
  email: string | null;
  walletAddress: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  createdAt: number;
  updatedAt: number;
}

function getDatabase() { return postgres; }

export async function upsertAuthUser(params: {
  provider: 'google' | 'solana';
  providerSubject: string;
  email?: string | null;
  walletAddress?: string | null;
  displayName?: string | null;
  avatarUrl?: string | null;
}): Promise<AuthUser> {
  const db = getDatabase();
  const now = Date.now();
  const id = crypto.randomUUID();
  const row = await db.prepare(`
    INSERT INTO token_monitor.auth_users (
      id, provider, provider_subject, email, wallet_address,
      display_name, avatar_url, created_at, updated_at
    ) VALUES (
      @id, @provider, @providerSubject, @email, @walletAddress,
      @displayName, @avatarUrl, @createdAt, @updatedAt
    )
    ON CONFLICT (provider, provider_subject) DO UPDATE SET
      email = COALESCE(excluded.email, auth_users.email),
      wallet_address = COALESCE(excluded.wallet_address, auth_users.wallet_address),
      display_name = COALESCE(excluded.display_name, auth_users.display_name),
      avatar_url = COALESCE(excluded.avatar_url, auth_users.avatar_url),
      updated_at = excluded.updated_at
    RETURNING id, provider, provider_subject AS "providerSubject", email,
      wallet_address AS "walletAddress", display_name AS "displayName",
      avatar_url AS "avatarUrl",
      created_at AS "createdAt", updated_at AS "updatedAt"
  `).get({
    id,
    provider: params.provider,
    providerSubject: params.providerSubject,
    email: params.email || null,
    walletAddress: params.walletAddress || null,
    displayName: params.displayName || null,
    avatarUrl: params.avatarUrl || null,
    createdAt: now,
    updatedAt: now,
  });
  return row as AuthUser;
}

export async function getAuthUserById(id: string): Promise<AuthUser | null> {
  const row = await getDatabase().prepare(`
    SELECT id, provider, provider_subject AS "providerSubject", email,
      wallet_address AS "walletAddress", display_name AS "displayName",
      avatar_url AS "avatarUrl",
      created_at AS "createdAt", updated_at AS "updatedAt"
    FROM token_monitor.auth_users
    WHERE id = ?
  `).get(id) as
    | {
        id: string;
        provider: 'google' | 'solana';
        providerSubject: string;
        email: string | null;
        walletAddress: string | null;
        displayName: string | null;
        avatarUrl: string | null;
        createdAt: number;
        updatedAt: number;
      }
    | undefined;
  return row || null;
}

export async function getAuthUserByProvider(
  provider: 'google' | 'solana',
  providerSubject: string
): Promise<AuthUser | null> {
  const row = await getDatabase().prepare(`
    SELECT id, provider, provider_subject AS "providerSubject", email,
      wallet_address AS "walletAddress", display_name AS "displayName",
      avatar_url AS "avatarUrl",
      created_at AS "createdAt", updated_at AS "updatedAt"
    FROM token_monitor.auth_users
    WHERE provider = ? AND provider_subject = ?
  `).get(provider, providerSubject) as
    | {
        id: string;
        provider: 'google' | 'solana';
        providerSubject: string;
        email: string | null;
        walletAddress: string | null;
        displayName: string | null;
        avatarUrl: string | null;
        createdAt: number;
        updatedAt: number;
      }
    | undefined;
  return row || null;
}

export async function createWalletNonce(walletAddress: string): Promise<{
  nonce: string;
  message: string;
  expiresAt: number;
}> {
  const nonce = crypto.randomBytes(24).toString('base64url');
  const expiresAt = Date.now() + 10 * 60 * 1000;
  const message =
    `Sign this Token Monitor authentication challenge:\n` +
    `Nonce: ${nonce}\nWallet: ${walletAddress}\nExpires: ${expiresAt}`;
  await getDatabase().prepare(`
    INSERT INTO token_monitor.wallet_auth_nonces (
      wallet_address, nonce, message, expires_at
    ) VALUES (
      @walletAddress, @nonce, @message, @expiresAt
    )
    ON CONFLICT(wallet_address) DO UPDATE SET
      nonce = excluded.nonce,
      message = excluded.message,
      expires_at = excluded.expires_at
  `).run({ walletAddress, nonce, message, expiresAt });
  return { nonce, message, expiresAt };
}

export async function consumeWalletNonce(
  walletAddress: string,
  nonce: string
): Promise<string | null> {
  const db = getDatabase();
  // DELETE ... RETURNING makes successful consumption atomic across processes.
  const row = await db.prepare(`
    DELETE FROM token_monitor.wallet_auth_nonces
    WHERE wallet_address = ? AND nonce = ? AND expires_at >= ?
    RETURNING message
  `).get(walletAddress, nonce, Date.now()) as { message: string } | undefined;
  return row?.message ?? null;
}

export interface FavoriteItem {
  assetId: string;
  note: string;
  addedAt: string;
}

export async function listFavorites(userId: string): Promise<FavoriteItem[]> {
  return await getDatabase().prepare(`
    SELECT asset_id AS "assetId", note, added_at AS "addedAt"
    FROM token_monitor.user_watchlist WHERE user_id = ? ORDER BY added_at DESC, asset_id
  `).all(userId) as FavoriteItem[];
}

/** Merging is idempotent and preserves account entries when a guest item conflicts. */
export async function mergeFavorites(userId: string, items: FavoriteItem[]): Promise<void> {
  await postgres.transaction(async () => {
    const plan = await limits(userId);
    const existing = new Set((await listFavorites(userId)).map(row => row.assetId));
    const additions = new Set(items.map(item => item.assetId).filter(id => !existing.has(id)));
    if (additions.size && existing.size + additions.size > plan.limit) {
      throw new PlanLimit(`${plan.name} allows ${plan.limit} tokens. Remove an asset or change plans.`);
    }
    await postgres.prepare(`INSERT INTO token_monitor.user_watchlist (user_id, asset_id, note, added_at)
    SELECT ?, "assetId", note, "addedAt" FROM jsonb_to_recordset(?::jsonb)
    AS incoming("assetId" text, note text, "addedAt" text)
    ON CONFLICT DO NOTHING`).run(userId, JSON.stringify(items));
  });
}

export async function removeFavorite(userId: string, assetId: string): Promise<boolean> {
  return (await getDatabase().prepare(`DELETE FROM token_monitor.user_watchlist WHERE user_id = ? AND asset_id = ?`).run(userId, assetId)).changes > 0;
}
