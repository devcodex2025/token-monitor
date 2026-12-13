'use client';
import HeroIcon from './HeroIcon';
import RelatedLinks from './RelatedLinks';
import ThemeSwitcher from './ThemeSwitcher';
import SiteFooter from './SiteFooter';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ReactNode, useRef, useState, useEffect } from 'react';
import SignInModal from '@/components/SignInModal';
import { signOut, useSession } from 'next-auth/react';

const icons: Record<string, React.ComponentProps<typeof HeroIcon>['name']> = {
  Home: 'Home',
  'Smart Money': 'flame',
  'Live Monitor': 'activity',
  'Early Radar': 'radar',
  'Wallet Radar': 'wallet',
  'Market Overview': 'PresentationChartLine',
  'Token Discovery': 'search',
  'Token Lifecycle': 'activity',
  Launchpads: 'flame',
  Narratives: 'GlobeAlt',
  'Market Events': 'bell',
  'Tokenized Stocks': 'BuildingLibrary',
  'New Listings': 'star',
  Issuers: 'Briefcase',
  'Market Analytics': 'PresentationChartLine',
  'Compare Stocks': 'activity',
  'Solana guides': 'DocumentChartBar',
  'Research Reports': 'search',
  'Compare Tokens': 'activity',
  'My Dashboard': 'UserCircle',
  'Demo Portfolios': 'Briefcase',
  Watchlists: 'star',
  Alerts: 'bell',
  Settings: 'UserCircle',
  'Plans & pricing': 'wallet',
  '$TMR token': 'GlobeAlt',
};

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
      ['Compare Stocks', '/stocks/compare'],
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
      ['Compare Tokens', '/compare'],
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

export default function DashboardShell({ children, title }: { children: ReactNode; title?: string }) {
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

  const [collapsed, setCollapsed] = useState(false);
  const [mobileReady, setMobileReady] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem('tm-sidebar') === 'closed');
    } catch {}
    const desktop = window.matchMedia('(min-width: 1024px)');
    const closeDrawer = () => drawer.current?.close();
    desktop.addEventListener('change', closeDrawer);
    return () => desktop.removeEventListener('change', closeDrawer);
  }, []);
  function toggleSidebar() {
    try {
      localStorage.setItem('tm-sidebar', collapsed ? 'open' : 'closed');
    } catch {}
    if (!collapsed) toggle.current?.focus();
    setCollapsed(!collapsed);
  }

  const navigation = (mobile: boolean) => (
    <>
      <div className="flex shrink-0 items-center justify-between border-b border-terminal-border pr-3">
        <Link
          href="/"
          onClick={() => drawer.current?.close()}
          className="flex h-[68px] items-center gap-2 pl-4"
        >
          <span className="tm-brand-icon" aria-hidden="true" />
          <span className="text-[17px] font-bold text-white">
            Token <span className="text-terminal-accent">Monitor</span>
          </span>
        </Link>

        <button
          className="nav-toggle"
          aria-label="Close navigation"
          onClick={() => (mobile ? drawer.current?.close() : toggleSidebar())}
        >
          <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
            <path d={mobile ? 'M6 6l12 12M6 18L18 6' : 'M15 5l-7 7 7 7'} />
          </svg>
        </button>
      </div>
      <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-3 py-4">
        {navSections.map((section) => (
          <div key={section.label} className="mb-5">
            <div className="mb-1.5 px-2 text-[9px] font-bold tracking-[0.16em] text-terminal-muted">
              {section.label}
            </div>
            {section.items.map(([label, href]) => {
              const active = href === (pathname === '/monitor' ? pathname + hash : pathname);
              return (
                <Link
                  prefetch={false}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => {
                    if (mobile) drawer.current?.close();
                    setHash(href.includes('#') ? '#' + href.split('#')[1] : '');
                  }}
                  key={label}
                  href={href}
                  className={`mb-0.5 flex h-8 items-center rounded-md px-2.5 text-[12px] transition ${
                    active
                      ? 'bg-terminal-selected text-terminal-link'
                      : 'text-terminal-secondary hover:bg-terminal-hover hover:text-white'
                  }`}
                >
                  <HeroIcon name={icons[label] ?? 'DocumentChartBar'} />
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
          <Link
            href="/watchlist"
            onClick={() => drawer.current?.close()}
            className="mt-3 block rounded-md bg-terminal-button px-3 py-2 text-center text-xs font-semibold text-white"
          >
            Open Watchlists
          </Link>
        </div>
      </div>
    </>
  );

  return (
    <div className="tm-shell min-h-screen bg-terminal-bg text-[#e5eaf3]" data-collapsed={collapsed}>
      <aside
        id="desktop-nav"
        className="tm-nav fixed inset-y-0 left-0 z-40 hidden border-r border-terminal-border bg-terminal-side lg:flex lg:flex-col"
      >
        {navigation(false)}
      </aside>
      <dialog
        id="mobile-nav"
        onClick={(e) => {
          if (e.target === e.currentTarget && e.clientX >= e.currentTarget.getBoundingClientRect().right)
            e.currentTarget.close();
        }}
        ref={drawer}
        className="tm-nav"
        aria-label="Navigation"
      >
        {mobileReady && navigation(true)}
      </dialog>
      <div className="tm-content">
        <header className="sticky top-0 z-30 flex h-[68px] items-center gap-3 border-b border-terminal-border bg-terminal-side/95 px-4 backdrop-blur md:px-6">
          <div className="flex">
            <button
              className="nav-toggle lg:hidden"
              aria-label="Open navigation"
              aria-haspopup="dialog"
              aria-controls="mobile-nav"
              onClick={() => {
                setMobileReady(true);
                drawer.current?.showModal();
              }}
            >
              <MenuIcon />
            </button>
            <button
              ref={toggle}
              className="nav-toggle hidden lg:grid"
              aria-expanded={!collapsed}
              aria-label={collapsed ? 'Open navigation' : 'Collapse navigation'}
              aria-controls="desktop-nav"
              onClick={toggleSidebar}
            >
              <MenuIcon />
            </button>
          </div>
          <Link
            href="/"
            aria-label="Token Monitor home"
            className="mr-auto flex items-center gap-2 lg:hidden"
          >
            <span className="tm-brand-icon" aria-hidden="true" />
            <span className="text-sm font-bold hidden min-[470px]:inline">Token Monitor</span>
          </Link>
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
          {title && <div className="hidden text-sm font-semibold text-[#cbd5e5] xl:block">{title}</div>}
          <ThemeSwitcher />
          {status === 'authenticated' ? (
            <div className="ml-auto flex items-center gap-2">
              <Link
                href="/account"
                className="hidden max-w-32 truncate text-xs text-terminal-secondary lg:block"
              >
                {session.user?.name || session.user?.email || 'Account'}
              </Link>
              <button
                type="button"
                onClick={() => void signOut({ callbackUrl: '/account' })}
                className="rounded-md border border-terminal-outline bg-terminal-tint px-3 py-2 text-xs font-semibold text-terminal-link"
              >
                Sign Out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setSignInOpen(true)}
              className="ml-auto rounded-md border border-terminal-outline bg-terminal-tint px-3 py-2 text-xs font-semibold text-terminal-link"
            >
              Sign In
            </button>
          )}
        </header>

        {children}
        <RelatedLinks path={pathname} />
        <SiteFooter />
      </div>

      <SignInModal open={signInOpen} onClose={() => setSignInOpen(false)} />
    </div>
  );
}

function MenuIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
    >
      <path d="M3 6h18M3 12h13M3 18h18" />
    </svg>
  );
}
