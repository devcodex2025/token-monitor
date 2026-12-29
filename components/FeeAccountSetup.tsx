'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { Connection, type VersionedTransaction } from '@solana/web3.js';
import { SWAP_FEE_AUTHORITY } from '@/lib/jupiterFeePolicy';
import { readSetupReceipt, removeSetupReceipt, sameSetupReceipt } from '@/lib/feeAccountSetupReceipt';
import { checkOperatorSetup, formatSetupSol, prepareOperatorSetup, submitOperatorSetup, SetupFlowError,
  type PreparedOperatorSetup, type SetupReceipt, type SetupRpc } from '@/lib/feeAccountSetupFlow';

type Props = {
  status: 'loading' | 'authenticated' | 'unauthenticated'; sessionId?: string; wallet?: string;
  rpc: SetupRpc; supportsV0: boolean; connect: () => void;
  sign?: (tx: VersionedTransaction) => Promise<VersionedTransaction>;
};
const storageKey = `tm-fee-setup:${SWAP_FEE_AUTHORITY}`;

export function FeeAccountSetupPanel({ status, sessionId, wallet, rpc, supportsV0, connect, sign }: Props) {
  const [draft, setDraft] = useState<PreparedOperatorSetup | null>(null);
  const [pending, setPending] = useState<SetupReceipt | null>(null);
  const [phase, setPhase] = useState<'idle' | 'reading' | 'ready' | 'signing' | 'pending' | 'complete' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const [busyView, setBusyView] = useState(false);
  const [storageBlocked, setStorageBlocked] = useState(false);
  const busy = useRef(false);
  const revision = useRef(0);
  const current = useRef({ status, sessionId, wallet, rpc });
  current.current = { status, sessionId, wallet, rpc };
  useEffect(() => {
    revision.current++; busy.current = false; setBusyView(false); setStorageBlocked(false); setDraft(null); setPending(null); setMessage(''); setPhase('idle');
    if (status === 'authenticated' && sessionId && wallet === SWAP_FEE_AUTHORITY) {
      try {
        const stored = readSetupReceipt(localStorage, storageKey);
        if (stored) { setPending(stored); setPhase('pending'); setMessage('A previous setup needs confirmation. Check it before preparing another.'); }
      } catch (error) { setStorageBlocked(true); setPhase('error'); setMessage(error instanceof SetupFlowError ? error.message : 'Could not read the setup receipt. Enable local storage before signing.'); }
    }
    return () => { revision.current++; };
  }, [status, sessionId, wallet, rpc]);
  useEffect(() => {
    if (!draft) return;
    const timer = setTimeout(() => { if (!busy.current) { setDraft(null); setPhase('idle'); setMessage('Estimate expired. Prepare again.'); } }, Math.max(0, draft.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [draft]);
  function identity(token: number) {
    return { wallet: () => current.current.wallet, isCurrent: () => token === revision.current && current.current.rpc === rpc &&
      current.current.status === 'authenticated' && current.current.sessionId === sessionId };
  }
  function clearReceipt(expected: SetupReceipt) { removeSetupReceipt(localStorage, storageKey, expected); setPending(null); }
  async function locked(action: () => Promise<void>) {
    if (!navigator.locks) throw new SetupFlowError('Use a current browser to confirm setup safely.');
    await navigator.locks.request(storageKey, { ifAvailable: true }, async lock => {
      if (!lock) throw new SetupFlowError('Setup is active in another tab. Check it later.');
      await action();
    });
  }
  async function run(action: (token: number) => Promise<void>) {
    if (busy.current) return;
    busy.current = true; setBusyView(true); const token = revision.current; setMessage('');
    try { await action(token); }
    catch (error) {
      if (token === revision.current) {
        setDraft(null);
        if (error instanceof SetupFlowError && error.pending) { setPending(error.pending); setPhase('pending'); }
        else setPhase('error');
        setMessage(error instanceof SetupFlowError ? error.message : 'Setup could not continue. Nothing was automatically retried.');
      }
    } finally { if (token === revision.current) { busy.current = false; setBusyView(false); } }
  }
  function prepare() {
    void run(async token => {
      if (localStorage.getItem(storageKey) !== null) throw new SetupFlowError('Check the previous setup receipt before preparing another.');
      try { localStorage.setItem(storageKey + ':probe', '1'); localStorage.removeItem(storageKey + ':probe'); }
      catch { throw new SetupFlowError('Enable local storage for the pending setup receipt before signing.'); }
      setPhase('reading');
      const next = await prepareOperatorSetup(rpc, identity(token));
      if (token !== revision.current) return;
      setDraft(next); setPhase(next.missing ? 'ready' : 'complete');
      if (!next.missing) setMessage('Both fee accounts are already verified. No transaction is needed.');
    });
  }
  function submit() {
    if (!draft || !sign || pending) return;
    void run(async token => {
      await locked(async () => {
        if (localStorage.getItem(storageKey) !== null) throw new SetupFlowError('Setup has a pending receipt. Check it first.');
        setPhase('signing');
        const receipt = await submitOperatorSetup(draft, rpc, identity(token), sign, next => {
          localStorage.setItem(storageKey, JSON.stringify(next)); setPending(next); setDraft(null); setPhase('pending');
        });
        if (token !== revision.current) return;
        clearReceipt(receipt); setPhase('complete'); setMessage(`Both fee accounts are verified. Confirmed signature: ${receipt.signature}`);
      });
    });
  }
  function check() {
    if (!pending) return;
    void run(async token => {
      await locked(async () => {
        const stored = readSetupReceipt(localStorage, storageKey);
        if (!stored) { setPending(null); setPhase('idle'); setMessage('Receipt was settled in another tab. Prepare again to verify account state.'); return; }
        if (!sameSetupReceipt(stored, pending)) throw new SetupFlowError('Setup receipt changed in another tab. Check the current receipt first.', stored);
        setPhase('reading');
        const result = await checkOperatorSetup(rpc, identity(token), pending);
        if (token !== revision.current) return;
        if (result === 'confirmed' || result === 'accounts_ready') { clearReceipt(pending); setPhase('complete'); setMessage(result === 'confirmed' ? 'Both fee accounts are verified.' : 'Both fee accounts are verified by account state. The stored signature was not confirmed.'); }
        else if (result === 'expired') { clearReceipt(pending); setPhase('error'); setMessage('The stored transaction expired without a confirmed signature. Nothing was resent. Prepare again to review a fresh setup.'); }
        else if (result === 'failed') { clearReceipt(pending); setPhase('error'); setMessage('The transaction failed on Solana. Network fees may have been spent. Prepare again to review a new setup.'); }
        else { setPhase('pending'); setMessage('Confirmation is still unknown. Check again later; do not submit a second setup.'); }
      });
    });
  }
  if (status === 'loading') return <p role="status">Loading session…</p>;
  if (status !== 'authenticated' || !sessionId) return <p><a href="/account">Sign in to continue</a></p>;
  const working = busyView;
  return <section className="tm-card tm-fee-setup" aria-label="Fee account setup">
    <p className="tm-fee-network">Operator setup · Solana mainnet</p>
    <h2>Fee receiving accounts</h2>
    <p>Create empty USDC and WSOL accounts for the approved recipient. This does not buy tokens, wrap SOL or change subscription prices.</p>
    <p>Recipient and payer <code>{SWAP_FEE_AUTHORITY}</code></p>
    {wallet !== SWAP_FEE_AUTHORITY ? <>
      <p>{wallet ? 'Switch to the approved recipient wallet to continue.' : 'Connect the approved recipient wallet to review setup.'}</p>
      <button className="tm-action" type="button" onClick={connect}>Connect recipient wallet</button>
    </> : !supportsV0 || !sign ? <p role="alert">This wallet must support signing v0 transactions.</p> : <>
      {!pending && phase !== 'complete' && <button className="tm-action" type="button" disabled={working || storageBlocked} onClick={prepare}>{working ? 'Checking setup…' : 'Prepare and simulate'}</button>}
      {draft && phase === 'ready' && <div className="tm-order-summary" aria-label="Mainnet setup summary">
        <p>Simulation passed · {draft.missing} missing account{draft.missing === 1 ? '' : 's'}</p>
        <dl><dt>Rent allowance</dt><dd>{formatSetupSol((BigInt(draft.rentPerAccount) * BigInt(draft.missing)).toString())} SOL</dd>
          <dt>Network fee estimate</dt><dd>{formatSetupSol(draft.networkFee)} SOL</dd>
          <dt>Estimated total</dt><dd>{formatSetupSol(draft.maximumCost)} SOL</dd></dl>
        <ul>{draft.plan.accounts.map(account => <li key={account.mint}>{account.symbol}<code>{account.tokenAccount}</code></li>)}</ul>
        <p>Estimate expires after 30 seconds. Current costs and simulation are checked again before your wallet prompt.</p>
        <button className="tm-action" type="button" disabled={working} onClick={submit}>Confirm mainnet setup in wallet</button>
      </div>}
      {pending && <div className="tm-order-summary" aria-label="Pending setup receipt"><p>Check this signature before any new setup.</p>
        <a href={`https://solscan.io/tx/${encodeURIComponent(pending.signature)}`} target="_blank" rel="noopener noreferrer"><code>{pending.signature}</code></a>
        <button className="tm-action" type="button" disabled={working} onClick={check}>Check confirmation</button></div>}
    </>}
    <p role={phase === 'error' ? 'alert' : 'status'} aria-live="polite">{message || (phase === 'signing' ? 'Review the exact accounts and costs in your wallet.' : phase === 'reading' ? 'Reading account state and simulating. No signature requested.' : '')}</p>
  </section>;
}

export default function FeeAccountSetup() {
  const { status, data } = useSession();
  const wallet = useWallet(); const { connection } = useConnection(); const { setVisible } = useWalletModal();
  const rpc = useMemo(() => new Connection(connection.rpcEndpoint, { commitment: 'confirmed', disableRetryOnRateLimit: true }), [connection.rpcEndpoint]);
  return <FeeAccountSetupPanel status={status} sessionId={data?.user?.id} wallet={wallet.publicKey?.toBase58()} rpc={rpc}
    supportsV0={wallet.wallet?.adapter.supportedTransactionVersions?.has(0) ?? false} connect={() => setVisible(true)}
    sign={wallet.signTransaction as Props['sign']} />;
}
