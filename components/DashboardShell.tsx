'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ReactNode, useState } from 'react';
import SignInModal from '@/components/SignInModal';
import { signOut, useSession } from 'next-auth/react';

const navSections = [
  {
    label: 'LIVE MONITOR',
    items: [
      ['Dashboard', '/'],
      ['Live Monitor', '/'],
      ['Early Radar', '/#early-radar'],
      ['Wallet Radar', '/#wallet-radar'],
    ],
  },
  {
    label: 'CRYPTO ANALYTICS',
    items: [
      ['Market Overview', '/analytics'],
      ['Token Discovery', '/analytics/discovery'],
      ['Token Lifecycle', '/analytics/lifecycle'],
      ['Launchpads', '/analytics/launchpads'],
      ['Narratives', '/analytics/narratives'],
      ['Market Events', '/analytics/events'],
    ],
  },
  {
    label: 'TOKENIZED ASSETS',
    items: [
      ['Tokenized Stocks', '/stocks'],
      ['Market Overview', '/stocks'],
      ['All Stocks', '/stocks'],
      ['New Listings', '/stocks/new'],
      ['Issuers', '/stocks/issuers'],
      ['Market Analytics', '/stocks/analytics'],
      ['Compare Assets', '/stocks/compare'],
      ['Watchlist', '/watchlist'],
      ['Price Divergence', '/analytics/stocks/divergence'],
      ['After-Hours', '/analytics/stocks/after-hours'],
      ['Adoption', '/analytics/stocks/adoption'],
      ['TradFi vs DeFi', '/analytics/stocks/tradfi-defi'],
    ],
  },
  {
    label: 'RESEARCH',
    items: [
      ['Research Reports', '/analytics/research'],
      ['Compare Assets', '/compare'],
      ['Reports', '/reports'],
    ],
  },
  {
    label: 'PERSONAL ACCOUNT',
    items: [
      ['My Dashboard', '/account'],
      ['Demo Portfolios', '/portfolios'],
      ['Watchlists', '/watchlist'],
      ['Alerts', '/alerts'],
      ['Settings', '/account/settings'],
    ],
  },
];

export default function DashboardShell({
  children,
  title,
}: {
  children: ReactNode;
  title?: string;
}) {
  const pathname = usePathname();
  const { data: session, status } = useSession();
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [signInOpen, setSignInOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[#070b12] text-[#e5eaf3]">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[224px] border-r border-[#1a2637] bg-[#0b111c] lg:flex lg:flex-col">
        <Link href="/" className="flex h-[68px] items-center gap-2 border-b border-[#1a2637] px-5">
          <span className="h-7 w-7 rounded-lg bg-gradient-to-br from-[#20a4ff] to-[#174bd6] shadow-[0_0_18px_rgba(32,164,255,.25)]" />
          <span className="text-[17px] font-bold text-white">
            Token <span className="text-[#59a7ff]">Monitor</span>
          </span>
        </Link>

        <nav className="flex-1 overflow-y-auto px-3 py-4">
          {navSections.map((section) => (
            <div key={section.label} className="mb-5">
              <div className="mb-1.5 px-2 text-[9px] font-bold tracking-[0.16em] text-[#607089]">
                {section.label}
              </div>
              {section.items.map(([label, href]) => {
                const active =
                  pathname === href ||
                  (href !== '/' && pathname.startsWith(href.split('#')[0]));
                return (
                  <Link
                    key={label}
                    href={href}
                    className={`mb-0.5 flex h-8 items-center rounded-md px-2.5 text-[12px] transition ${
                      active
                        ? 'bg-[#14396b] text-[#75baff]'
                        : 'text-[#9aa6b8] hover:bg-[#111b2a] hover:text-white'
                    }`}
                  >
                    <span className={`mr-2 h-1.5 w-1.5 rounded-full ${active ? 'bg-[#50a7ff]' : 'bg-[#526174]'}`} />
                    {label}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="border-t border-[#1a2637] p-3">
          <div className="rounded-lg border border-[#18355e] bg-[#0d1a2b] p-3">
            <div className="text-xs font-semibold text-white">Personal workspace</div>
            <div className="mt-1 text-[10px] leading-4 text-[#7f8da1]">
              Public analytics require no account.
            </div>
            <Link href="/watchlist" className="mt-3 block rounded-md bg-[#1e6de5] px-3 py-2 text-center text-xs font-semibold text-white">
              Open Watchlists
            </Link>
          </div>
        </div>
      </aside>

      <div className="lg:pl-[224px]">
        <header className="sticky top-0 z-30 flex h-[68px] items-center gap-3 border-b border-[#1a2637] bg-[#0b111c]/95 px-4 backdrop-blur md:px-6">
          <Link href="/analytics" className="mr-auto flex items-center gap-2 lg:hidden">
            <span className="h-6 w-6 rounded-md bg-[#1e6de5]" />
            <span className="text-sm font-bold">Token Monitor</span>
          </Link>
          <details className="relative lg:hidden">
            <summary className="cursor-pointer rounded border border-[#1d64a8] px-2 py-1.5 text-xs text-[#79bfff]">Menu</summary>
            <nav aria-label="Mobile navigation" className="absolute right-0 top-10 z-50 max-h-[75vh] w-64 overflow-y-auto rounded-lg border border-[#1a2637] bg-[#0b111c] p-3 shadow-xl">
              {navSections.map((section) => <div key={section.label} className="mb-3"><div className="px-2 py-1 text-[10px] font-bold text-[#7f8da1]">{section.label}</div>{section.items.map(([label, href]) => <Link key={`${section.label}:${label}`} href={href} className="block rounded px-2 py-2 text-xs text-[#cbd5e5] hover:bg-[#111b2a]">{label}</Link>)}</div>)}
            </nav>
          </details>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const value = search.trim();
              if (!value) return;
              if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value)) {
                router.push(`/tokens/${value}`);
              } else {
                router.push(`/analytics/discovery?q=${encodeURIComponent(value)}`);
              }
            }}
            className="mx-auto hidden w-full max-w-xl md:block"
          >
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search tokens, stocks, ETFs, wallets..."
              className="h-9 w-full rounded-md border border-[#1d2a3d] bg-[#111927] px-3 text-xs text-white placeholder:text-[#69778b] focus:border-[#2c74bd] focus:outline-none"
            />
          </form>
          {title && (
            <div className="hidden text-sm font-semibold text-[#cbd5e5] xl:block">{title}</div>
          )}
          {status === 'authenticated' ? (
            <div className="ml-auto flex items-center gap-2"><Link href="/account" className="hidden max-w-32 truncate text-xs text-[#9aa6b8] sm:block">{session.user?.name || session.user?.email || 'Account'}</Link><button type="button" onClick={() => void signOut({ callbackUrl: '/account' })} className="rounded-md border border-[#1d64a8] bg-[#153861] px-3 py-2 text-xs font-semibold text-[#79bfff]">Sign Out</button></div>
          ) : (
            <button type="button" onClick={() => setSignInOpen(true)} className="ml-auto rounded-md border border-[#1d64a8] bg-[#153861] px-3 py-2 text-xs font-semibold text-[#79bfff]">Sign In</button>
          )}
        </header>

        {children}
      </div>

      <SignInModal open={signInOpen} onClose={() => setSignInOpen(false)} />
    </div>
  );
}
