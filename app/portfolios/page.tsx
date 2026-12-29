'use client';

import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { ShimmeringText } from '@/components/bklit/shimmering-text';
import { FadeContent } from '@/components/react-bits/Effects';
import DashboardShell from '@/components/DashboardShell';
import { SavedPortfolioBuy } from '@/components/SavedPortfolioBuy';
import SignInModal from '@/components/SignInModal';

export default function PortfoliosPage() {
  const { status } = useSession();
  const [signInOpen, setSignInOpen] = useState(false);
  const [listState, setListState] = useState<"loading" | "ready" | "error">("loading");
  const [portfolios, setPortfolios] = useState<Array<{
    id: string;
    portfolioType: 'stocks' | 'crypto';
    cashBalanceCents: string;
  }>>([]);

  useEffect(() => {
    if (status !== 'authenticated') return;
    const controller = new AbortController();
    setListState('loading');
    fetch('/api/demo-portfolios', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok || !Array.isArray(payload.portfolios)) throw new Error();
        setPortfolios(payload.portfolios);
        setListState('ready');
      })
      .catch(() => { if (!controller.signal.aborted) setListState('error'); });
    return () => controller.abort();
  }, [status]);

  return (
    <DashboardShell title="Demo Portfolios">
      <main className="min-h-screen p-4 md:p-6">
        <div className="mx-auto max-w-[1500px] space-y-5">
          <header>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-terminal-accent">
              DEMO / PAPER TRADING
            </p>
            <h1 className="mt-1 text-2xl font-bold text-white">Portfolio Overview</h1>
            <p className="mt-2 text-sm text-terminal-secondary">
              Independent simulated cash portfolios for verified tokenized stocks and Solana crypto assets.
            </p>
          </header>

          <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-terminal-outline bg-terminal-panel p-5">
            <div>
              <h2 className="font-semibold text-white">Track an existing portfolio</h2>
              <p className="mt-1 text-sm text-terminal-secondary">View real balances and available market prices by Solana wallet address.</p>
            </div>
            <Link href="/portfolios/tracker" className="rounded-lg bg-terminal-tint px-4 py-2 text-sm font-semibold text-terminal-link">Open Portfolio Tracker</Link>
          </section>

          {status === 'loading' || (status === 'authenticated' && listState === 'loading') ? (
            <p role="status"><ShimmeringText text="Loading demo portfolios…" /></p>
          ) : status === 'authenticated' && listState === 'error' ? (
            <p role="alert">Could not load your portfolios. <button className="underline" onClick={() => window.location.reload()}>Retry</button></p>
          ) : status === 'unauthenticated' ? (
            <section className="terminal-panel p-6">
              <h2 className="font-semibold text-terminal-accent">Authentication required</h2>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-terminal-secondary">
                Sign in with Google or a Solana wallet to create and access private virtual portfolios.
                A connected wallet is not required to browse public market data.
              </p>
              <button
                type="button"
                onClick={() => setSignInOpen(true)}
                className="mt-4 rounded-md bg-terminal-button px-4 py-2 text-sm font-semibold text-white"
              >
                Sign In
              </button>
            </section>
          ) : (
            <FadeContent className="grid gap-4 md:grid-cols-2">
              {[
                {
                  type: 'stocks' as const,
                  title: 'Stock Demo Portfolio',
                  description:
                    'Trade verified issuer-specific Solana tokenized stocks and ETFs with virtual USD.',
                  href: '/portfolios/stocks',
                },
                {
                  type: 'crypto' as const,
                  title: 'Crypto Demo Portfolio',
                  description:
                    'Trade discoverable Solana tokens without blockchain transactions or real funds.',
                  href: '/portfolios/crypto',
                },
              ].map((card) => {
                const portfolio = portfolios.find(
                  (item) => item.portfolioType === card.type
                );
                return (
                  <article key={card.type} className="tm-portfolio-card terminal-panel p-6">
                    <div className="text-xs font-bold uppercase tracking-[0.12em] text-terminal-accent">
                      DEMO
                    </div>
                    <h2 className="mt-2 text-lg font-bold text-white">{card.title}</h2>
                    <p className="mt-2 min-h-10 text-sm text-terminal-secondary">{card.description}</p>
                    <p className="mt-4 grid gap-1 text-xs text-terminal-muted">
                      Virtual cash
                      <strong className="text-3xl tracking-tight text-terminal-text tabular-nums">
                        {portfolio
                          ? `$${(
                            Number(BigInt(portfolio.cashBalanceCents)) / 100
                          ).toLocaleString(undefined, {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}`
                          : 'Not initialized'}
                      </strong>
                    </p>
                    <Link
                      href={card.href}
                      className="mt-4 inline-block rounded-md bg-terminal-button px-4 py-2 text-xs font-semibold text-white"
                    >
                      Open Portfolio
                    </Link>
                    {portfolio && <SavedPortfolioBuy key={portfolio.id} portfolio={portfolio}/>}
                  </article>
                );
              })}
            </FadeContent>
          )}
        </div>
      </main>
      <SignInModal open={signInOpen} onClose={() => setSignInOpen(false)} />
    </DashboardShell>
  );
}
