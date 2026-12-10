import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const dataDirectory = path.join(process.cwd(), 'data');
const databasePath = path.join(dataDirectory, 'auth.sqlite');

let database: Database.Database | null = null;

export interface AuthUser {
  id: string;
  provider: 'google' | 'solana';
  providerSubject: string;
  email: string | null;
  walletAddress: string | null;
  displayName: string | null;
  createdAt: number;
  updatedAt: number;
}

function getDatabase(): Database.Database {
  if (database) return database;
  fs.mkdirSync(dataDirectory, { recursive: true });
  database = new Database(databasePath);
  database.pragma('journal_mode = WAL');
  database.exec(`
    CREATE TABLE IF NOT EXISTS auth_users (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      provider_subject TEXT NOT NULL,
      email TEXT,
      wallet_address TEXT,
      display_name TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      UNIQUE(provider, provider_subject)
    );
    CREATE TABLE IF NOT EXISTS wallet_auth_nonces (
      wallet_address TEXT PRIMARY KEY,
      nonce TEXT NOT NULL,
      message TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS auth_sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      FOREIGN KEY(user_id) REFERENCES auth_users(id)
    );
  `);
  return database;
}

export function upsertAuthUser(params: {
  provider: 'google' | 'solana';
  providerSubject: string;
  email?: string | null;
  walletAddress?: string | null;
  displayName?: string | null;
}): AuthUser {
  const db = getDatabase();
  const now = Date.now();
  const existing = db.prepare(`
    SELECT id, provider, provider_subject AS providerSubject, email,
      wallet_address AS walletAddress, display_name AS displayName,
      created_at AS createdAt, updated_at AS updatedAt
    FROM auth_users
    WHERE provider = @provider AND provider_subject = @providerSubject
  `).get(params) as
    | {
        id: string;
        provider: 'google' | 'solana';
        providerSubject: string;
        email: string | null;
        walletAddress: string | null;
        displayName: string | null;
        createdAt: number;
        updatedAt: number;
      }
    | undefined;

  if (existing) {
    db.prepare(`
      UPDATE auth_users
      SET email = COALESCE(@email, email),
        wallet_address = COALESCE(@walletAddress, wallet_address),
        display_name = COALESCE(@displayName, display_name),
        updated_at = @updatedAt
      WHERE id = @id
    `).run({
      id: existing.id,
      email: params.email || null,
      walletAddress: params.walletAddress || null,
      displayName: params.displayName || null,
      updatedAt: now,
    });
    return getAuthUserById(existing.id)!;
  }

  const id = crypto.randomUUID();
  db.prepare(`
    INSERT INTO auth_users (
      id, provider, provider_subject, email, wallet_address,
      display_name, created_at, updated_at
    ) VALUES (
      @id, @provider, @providerSubject, @email, @walletAddress,
      @displayName, @createdAt, @updatedAt
    )
  `).run({
    id,
    provider: params.provider,
    providerSubject: params.providerSubject,
    email: params.email || null,
    walletAddress: params.walletAddress || null,
    displayName: params.displayName || null,
    createdAt: now,
    updatedAt: now,
  });
  return getAuthUserById(id)!;
}

export function getAuthUserById(id: string): AuthUser | null {
  const row = getDatabase().prepare(`
    SELECT id, provider, provider_subject AS providerSubject, email,
      wallet_address AS walletAddress, display_name AS displayName,
      created_at AS createdAt, updated_at AS updatedAt
    FROM auth_users
    WHERE id = ?
  `).get(id) as
    | {
        id: string;
        provider: 'google' | 'solana';
        providerSubject: string;
        email: string | null;
        walletAddress: string | null;
        displayName: string | null;
        createdAt: number;
        updatedAt: number;
      }
    | undefined;
  return row || null;
}

export function getAuthUserByProvider(
  provider: 'google' | 'solana',
  providerSubject: string
): AuthUser | null {
  const row = getDatabase().prepare(`
    SELECT id, provider, provider_subject AS providerSubject, email,
      wallet_address AS walletAddress, display_name AS displayName,
      created_at AS createdAt, updated_at AS updatedAt
    FROM auth_users
    WHERE provider = ? AND provider_subject = ?
  `).get(provider, providerSubject) as
    | {
        id: string;
        provider: 'google' | 'solana';
        providerSubject: string;
        email: string | null;
        walletAddress: string | null;
        displayName: string | null;
        createdAt: number;
        updatedAt: number;
      }
    | undefined;
  return row || null;
}

export function createWalletNonce(walletAddress: string): {
  nonce: string;
  message: string;
  expiresAt: number;
} {
  const nonce = crypto.randomBytes(24).toString('base64url');
  const expiresAt = Date.now() + 10 * 60 * 1000;
  const message =
    `Sign this Token Monitor authentication challenge:\n` +
    `Nonce: ${nonce}\nWallet: ${walletAddress}\nExpires: ${expiresAt}`;
  getDatabase().prepare(`
    INSERT INTO wallet_auth_nonces (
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

export function consumeWalletNonce(
  walletAddress: string,
  nonce: string
): string | null {
  const row = getDatabase().prepare(`
    SELECT message, expires_at AS expiresAt
    FROM wallet_auth_nonces
    WHERE wallet_address = ? AND nonce = ?
  `).get(walletAddress, nonce) as
    | { message: string; expiresAt: number }
    | undefined;
  if (!row || row.expiresAt < Date.now()) {
    getDatabase().prepare(`
      DELETE FROM wallet_auth_nonces
      WHERE wallet_address = ?
    `).run(walletAddress);
    return null;
  }
  getDatabase().prepare(`
    DELETE FROM wallet_auth_nonces
    WHERE wallet_address = ?
  `).run(walletAddress);
  return row.message;
}
