import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import axios from 'axios';
import { Connection, PublicKey } from '@solana/web3.js';
import { NextRequest } from 'next/server';
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'token-monitor-wallet-pages-'));
process.env.TOKEN_MONITOR_DATA_DIR = directory;
delete process.env.COINGECKO_API_KEY; delete process.env.COINGECKO_PRO_API_KEY; delete process.env.COINGECKO_DEMO_API_KEY;
const originalAccount = Connection.prototype.getParsedAccountInfo;
const originalTokens = Connection.prototype.getParsedTokenAccountsByOwner;
const originalGet = axios.get;
Connection.prototype.getParsedAccountInfo = (async () => ({ value: { owner: new PublicKey('11111111111111111111111111111111'), data: {} } })) as unknown as typeof Connection.prototype.getParsedAccountInfo;
Connection.prototype.getParsedTokenAccountsByOwner = (async (_owner: PublicKey, filter: { programId: PublicKey } | { mint: PublicKey }) => ({ value: 'programId' in filter && filter.programId.toBase58() === 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' ? Array.from({ length: 121 }, (_, index) => ({ account: { data: { parsed: { info: { mint: `mint-${index}`, tokenAmount: { amount: '100', decimals: 2, uiAmount: 1 } } } } } })) : [] })) as unknown as typeof Connection.prototype.getParsedTokenAccountsByOwner;
axios.get = (async () => ({ data: { data: [], included: [] } })) as typeof axios.get;
const { runWalletAudit } = await import('../lib/walletAudit');
const { POST } = await import('../app/api/cg/wallet-audit/route');
try {
  const walletAddress = 'vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg';
  const first = await runWalletAudit({ walletAddress });
  const second = await runWalletAudit({ walletAddress, offset: first.meta.nextOffset! });
  const third = await runWalletAudit({ walletAddress, offset: second.meta.nextOffset! });
  assert.deepEqual([first.tokens.length, second.tokens.length, third.tokens.length], [60, 60, 1]);
  assert.equal(first.summary.totalSplAccounts, 121);
  assert.equal(third.meta.nextOffset, null);
  assert.equal(new Set([...first.tokens, ...second.tokens, ...third.tokens].map((item) => item.mint)).size, 121);
  const bad = await POST(new NextRequest('http://localhost/api/cg/wallet-audit', { method: 'POST', body: JSON.stringify({ walletAddress, offset: -1 }) }));
  assert.equal(bad.status, 400);
  console.log('Wallet RPC holdings pagination, coverage and offset validation checks passed');
} finally {
  Connection.prototype.getParsedAccountInfo = originalAccount;
  Connection.prototype.getParsedTokenAccountsByOwner = originalTokens;
  axios.get = originalGet; fs.rmSync(directory, { recursive: true, force: true });
}
