'use client';
import ThemeSwitcher from './ThemeSwitcher';
import SiteFooter from './SiteFooter';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ReactNode, useState, useEffect } from 'react';
import SignInModal from '@/components/SignInModal';
import { signOut, useSession } from 'next-auth/react';

const navSections = [
  {
    label: 'WORKSPACE',
    items: [
      ['Home', '/'],
      ['Smart Money', '/monitor#smart-money'],
      ['Live Monitor', '/monitor'],
      ['Early Radar', '/early-radar'],
      ['Wallet Radar', '/monitor#wallet-radar'],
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
      ['Solana guides', '/guides'],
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
      ['Plans & pricing', '/pricing'],
      ['$TMR token', '/tmr'],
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
  const [hash, setHash] = useState('');
  useEffect(() => {
    const sync = () => setHash(location.hash);
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, [pathname]);
  const { data: session, status } = useSession();
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [signInOpen, setSignInOpen] = useState(false);

  return (
    <div className="tm-shell min-h-screen bg-terminal-bg text-[#e5eaf3]">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[224px] border-r border-terminal-border bg-terminal-side lg:flex lg:flex-col">
        <Link href="/" className="flex h-[68px] items-center gap-2 border-b border-terminal-border px-5">
          <span className="tm-brand-icon" aria-hidden="true" />
          <span className="text-[17px] font-bold text-white">
            Token <span className="text-terminal-accent">Monitor</span>
          </span>
        </Link>

        <nav className="flex-1 overflow-y-auto px-3 py-4">
          {navSections.map((section) => (
            <div key={section.label} className="mb-5">
              <div className="mb-1.5 px-2 text-[9px] font-bold tracking-[0.16em] text-terminal-muted">
                {section.label}
              </div>
              {section.items.map(([label, href]) => {
                const active = href === (pathname === "/monitor" ? pathname + hash : pathname);
                return (
                  <Link
                    onClick={() => setHash(href.includes("#") ? "#" + href.split("#")[1] : "")} key={label}
                    href={href}
                    className={`mb-0.5 flex h-8 items-center rounded-md px-2.5 text-[12px] transition ${
                      active
                        ? 'bg-terminal-selected text-terminal-link'
                        : 'text-terminal-secondary hover:bg-terminal-hover hover:text-white'
                    }`}
                  >
                    <span className={`mr-2 h-1.5 w-1.5 rounded-full ${active ? 'bg-terminal-accent' : 'bg-[#526174]'}`} />
                    {label}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="border-t border-terminal-border p-3">
          <div className="rounded-lg border border-terminal-line bg-terminal-input p-3">
            <div className="text-xs font-semibold text-white">Personal workspace</div>
            <div className="mt-1 text-[10px] leading-4 text-terminal-muted">
              Public analytics require no account.
            </div>
            <Link href="/watchlist" className="mt-3 block rounded-md bg-terminal-button px-3 py-2 text-center text-xs font-semibold text-white">
              Open Watchlists
            </Link>
          </div>
        </div>
      </aside>

      <div className="lg:pl-[224px]">
        <header className="sticky top-0 z-30 flex h-[68px] items-center gap-3 border-b border-terminal-border bg-terminal-side/95 px-4 backdrop-blur md:px-6">
          <Link href="/" className="mr-auto flex items-center gap-2 lg:hidden">
            <span className="tm-brand-icon" aria-hidden="true" />
            <span className="text-sm font-bold hidden min-[470px]:inline">Token Monitor</span>
          </Link>
          <details className="relative lg:hidden">
            <summary className="cursor-pointer rounded border border-terminal-outline px-2 py-1.5 text-xs text-terminal-link">Menu</summary>
            <nav aria-label="Mobile navigation" className="absolute right-0 top-10 z-50 max-h-[75vh] w-64 overflow-y-auto rounded-lg border border-terminal-border bg-terminal-side p-3 shadow-xl">
              {navSections.map((section) => <div key={section.label} className="mb-3"><div className="px-2 py-1 text-[10px] font-bold text-terminal-muted">{section.label}</div>{section.items.map(([label, href]) => <Link key={`${section.label}:${label}`} href={href} className="block rounded px-2 py-2 text-xs text-[#cbd5e5] hover:bg-terminal-hover">{label}</Link>)}</div>)}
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
            className="mx-auto hidden min-w-0 flex-1 max-w-xl md:block"
          >
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search tokens, stocks, ETFs, wallets..."
              className="h-9 w-full rounded-md border border-terminal-line bg-terminal-input px-3 text-xs text-white placeholder:text-[#69778b] focus:border-terminal-outline focus:outline-none"
            />
          </form>
          {title && (
            <div className="hidden text-sm font-semibold text-[#cbd5e5] xl:block">{title}</div>
          )}
          <ThemeSwitcher />
          {status === 'authenticated' ? (
            <div className="ml-auto flex items-center gap-2"><Link href="/account" className="hidden max-w-32 truncate text-xs text-terminal-secondary lg:block">{session.user?.name || session.user?.email || 'Account'}</Link><button type="button" onClick={() => void signOut({ callbackUrl: '/account' })} className="rounded-md border border-terminal-outline bg-terminal-tint px-3 py-2 text-xs font-semibold text-terminal-link">Sign Out</button></div>
          ) : (
            <button type="button" onClick={() => setSignInOpen(true)} className="ml-auto rounded-md border border-terminal-outline bg-terminal-tint px-3 py-2 text-xs font-semibold text-terminal-link">Sign In</button>
          )}
        </header>

        {children}
        <SiteFooter />
      </div>

      <SignInModal open={signInOpen} onClose={() => setSignInOpen(false)} />
    </div>
  );
}
