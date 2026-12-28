'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Image from 'next/image';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { useWallet } from '@solana/wallet-adapter-react';
import { getProviders, signIn } from 'next-auth/react';
import bs58 from 'bs58';
import { ShimmeringText } from '@/components/bklit/shimmering-text';
import { trackProductIntent } from '@/lib/productAnalytics';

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
  const titleId = useId();
  const descriptionId = useId();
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
      className="fixed inset-0 z-50 grid items-center justify-items-center overflow-y-auto bg-black/75 px-4 py-5 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
    >
      <div ref={dialogRef} className="tm-sign-in relative w-full max-w-[430px] rounded-[22px] border border-terminal-outline bg-terminal-panel p-5 shadow-2xl sm:p-7">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign in"
          className="absolute right-3 top-3 grid h-10 w-10 place-items-center rounded-lg text-xl text-terminal-muted hover:bg-terminal-tint hover:text-terminal-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-terminal-accent"
        >
          ×
        </button>
        <div className="text-center">
          <span className="mx-auto mb-4 grid h-16 w-16 place-items-center rounded-2xl border border-terminal-outline bg-terminal-bg" aria-hidden="true">
            <span className="tm-brand-icon" style={{ width: 46, height: 46 }} />
          </span>
          <h2 id={titleId} className="text-xl font-bold tracking-tight text-terminal-text sm:text-2xl">
            Sign in to Token Monitor
          </h2>
          <p id={descriptionId} className="mt-2 text-sm leading-relaxed text-terminal-muted">
            Save watchlists, follow wallets, and create price alerts.
          </p>
        </div>

        <div className="mt-6 space-y-2.5">
          <button
            type="button"
            disabled={googleState !== 'available'}
            onClick={() => {
              trackProductIntent({ name: 'sign_in_started', method: 'google' });
              void signIn('google', {
                callbackUrl: window.location.pathname,
              });
            }}
            className="flex min-h-[52px] w-full items-center gap-3 rounded-xl border border-[#8e918f] bg-[#131314] px-3 py-2 text-left text-sm font-semibold text-[#e3e3e3] transition-colors hover:bg-[#232324] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terminal-accent disabled:cursor-not-allowed disabled:opacity-70"
          >
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white" aria-hidden="true">
              <Image src="/logos/google-g.png" width={18} height={18} alt="" />
            </span>
            <span className="flex-1">Continue with Google</span>
            {googleState !== 'available' && (
              <span className="text-right text-[11px] font-normal text-[#c4c7c5]">
                {googleState === 'loading'
                  ? <ShimmeringText text="Checking…" className="[--color:#c4c7c5] [--shimmering-color:white]" />
                  : 'Unavailable'}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              if (connected && !signMessage) { setMessage('This wallet does not support message signing. Choose another wallet.'); return; }
              trackProductIntent({ name: 'sign_in_started', method: 'wallet' });
              setWalletRequested(true); if (!connected) setVisible(true);
            }}
            className="flex min-h-[52px] w-full items-center gap-3 rounded-xl border border-terminal-outline bg-terminal-bg px-3 py-2 text-left text-sm font-semibold text-terminal-text transition-colors hover:bg-terminal-tint focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terminal-accent"
          >
            <span className="grid h-7 w-7 shrink-0 place-items-center" aria-hidden="true">
              <Image src="/logos/solana-logomark.png" width={21} height={21} alt="" className="h-[21px] w-[21px] object-contain" />
            </span>
            <span className="flex-1">{connected ? 'Sign in with connected wallet' : 'Continue with Solana wallet'}</span>
            <span aria-hidden="true" className="text-lg text-terminal-muted">›</span>
          </button>

          {message && (
            <div role="status" className="rounded-lg border border-terminal-outline bg-terminal-tint px-3 py-2 text-xs text-terminal-text">
              {message}
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-lg py-2.5 text-sm font-semibold text-terminal-link hover:bg-terminal-tint focus-visible:outline focus-visible:outline-2 focus-visible:outline-terminal-accent"
          >
            Continue as guest
          </button>
        </div>
      </div>
    </div>
  );
}
