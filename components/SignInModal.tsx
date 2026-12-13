'use client';

import { useEffect, useRef, useState } from 'react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { useWallet } from '@solana/wallet-adapter-react';
import { getProviders, signIn } from 'next-auth/react';
import bs58 from 'bs58';

export default function SignInModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [message, setMessage] = useState('');
  const [googleState, setGoogleState] = useState<'loading' | 'available' | 'unavailable'>('loading');
  const [walletRequested, setWalletRequested] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const { setVisible } = useWalletModal();
  const { connected, publicKey, signMessage } = useWallet();
  const walletSignAttempted = useRef(false);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    dialog?.querySelector<HTMLElement>('button:not([disabled])')?.focus();
    const onKey = (event: KeyboardEvent) => {
      // The wallet adapter renders its own modal in a portal above this dialog.
      if (document.querySelector('.wallet-adapter-modal')) return;
      if (event.key === 'Escape') { event.preventDefault(); onClose(); return; }
      if (event.key !== 'Tab' || !dialog) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'));
      if (!focusable.length) { event.preventDefault(); return; }
      const first = focusable[0]; const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); previous?.focus(); };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setGoogleState('loading');
    getProviders().then((providers) => { if (active) setGoogleState(providers?.google ? 'available' : 'unavailable'); })
      .catch(() => { if (active) setGoogleState('unavailable'); });
    return () => { active = false; };
  }, [open]);

  useEffect(() => {
    if (!open) {
      walletSignAttempted.current = false;
      setWalletRequested(false);
      setMessage('');
      return;
    }
    if (
      !walletRequested ||
      !connected ||
      !publicKey ||
      !signMessage ||
      walletSignAttempted.current
    ) {
      return;
    }
    walletSignAttempted.current = true;
    const authenticateWallet = async () => {
      try {
        setMessage('Waiting for your wallet signature...');
        const address = publicKey.toBase58();
        const challengeResponse = await fetch('/api/auth/wallet-challenge', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ address }),
        });
        const challenge = await challengeResponse.json();
        if (!challengeResponse.ok) {
          throw new Error(challenge.error || 'Unable to create authentication challenge');
        }
        const signatureBytes = await signMessage(
          new TextEncoder().encode(challenge.message)
        );
        const result = await signIn('wallet', {
          address,
          nonce: challenge.nonce,
          signature: bs58.encode(signatureBytes),
          redirect: false,
          callbackUrl: window.location.pathname,
        });
        if (!result?.ok || result.error) {
          throw new Error('Wallet signature could not be verified');
        }
        setMessage('Wallet authentication successful.');
        window.location.assign(window.location.pathname);
      } catch (error) {
        setMessage(
          error instanceof Error
            ? error.message
            : 'Wallet authentication failed'
        );
        walletSignAttempted.current = false;
        setWalletRequested(false);
      }
    };
    void authenticateWallet();
  }, [open, walletRequested, connected, publicKey, signMessage]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#02040a]/80 px-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sign-in-title"
    >
      <div ref={dialogRef} className="relative w-full max-w-[430px] rounded-2xl border border-[#2a3b55] bg-[#111a2a] p-6 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign in"
          className="absolute right-4 top-3 text-xl text-[#91a0b5]"
        >
          ×
        </button>
        <div className="text-center">
          <div className="mx-auto mb-3 h-9 w-9 rounded-lg bg-gradient-to-br from-[#20a4ff] to-[#174bd6]" />
          <h2 id="sign-in-title" className="text-xl font-bold text-white">
            Welcome to Token Monitor
          </h2>
          <p className="mt-2 text-sm text-[#aab5c5]">
            Sign in to save watchlists and create alerts.
          </p>
        </div>

        <div className="mt-6 space-y-2.5">
          <button
            type="button"
            disabled={googleState !== 'available'}
            onClick={() =>
              void signIn('google', {
                callbackUrl: window.location.pathname,
              })
            }
            className="flex w-full items-center justify-between rounded-lg border border-[#26374d] px-4 py-3 text-sm text-white"
          >
            <span>Continue with Google</span>
            <span className="text-[10px] text-[#91a0b5]">{googleState === 'loading' ? 'Checking…' : googleState === 'available' ? 'OAuth' : 'Not configured'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (connected && !signMessage) { setMessage('This wallet does not support message signing. Choose another wallet.'); return; }
              setWalletRequested(true); if (!connected) setVisible(true);
            }}
            className="flex h-12 w-full items-center justify-between rounded-lg border border-[#26374d] px-4 text-sm font-semibold text-white"
          >
            <span>{connected ? 'Sign in with connected wallet' : 'Connect Solana Wallet'}</span>
            <span>›</span>
          </button>

          {message && (
            <div role="status" className="rounded-md border border-[#5b4b29] bg-[#261f12] px-3 py-2 text-xs text-[#d8b96a]">
              {message}
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="mt-2 w-full py-2 text-sm text-terminal-link"
          >
            Continue as Guest
          </button>
          <p className="text-center text-[11px] text-terminal-muted">
            No wallet required. No transactions.
          </p>
        </div>
      </div>
    </div>
  );
}
