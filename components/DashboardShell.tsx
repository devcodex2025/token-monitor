'use client';
import HeroIcon from './HeroIcon';
import RelatedLinks from './RelatedLinks';
import ThemeSwitcher from './ThemeSwitcher';
import SiteFooter from './SiteFooter';
import WorkspaceSearch from './WorkspaceSearch';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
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
  'Price Divergence': 'PresentationChartLine',
  'After-Hours': 'radar',
  Adoption: 'UserCircle',
  'TradFi vs DeFi': 'GlobeAlt',
  'Solana guides': 'DocumentChartBar',
  'Research Reports': 'search',
  'Compare Tokens': 'activity',
  Reports: 'DocumentChartBar',
  'My Dashboard': 'UserCircle',
  'Demo Portfolios': 'Briefcase',
  'Portfolio Tracker': 'wallet',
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
      ['Smart Money', '/smart-money'],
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
      ['Portfolio Tracker', '/portfolios/tracker'],
      ['Watchlists', '/watchlist'],
      ['Alerts', '/alerts'],
      ['Settings', '/account/settings'],
      ['Plans & pricing', '/pricing'],
      ['$TMR token', '/tmr'],
    ],
  },
];

const sidebarModes = [
  { value: 'open', label: 'Expand sidebar', icon: 'M9 4v16' },
  { value: 'mini', label: 'Minimize sidebar', icon: 'M6.5 4v16' },
  { value: 'closed', label: 'Hide sidebar', icon: 'M8 12h8' },
] as const;
type SidebarMode = (typeof sidebarModes)[number]['value'];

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
  const [signInOpen, setSignInOpen] = useState(false);

  const [sidebarMode, setSidebarMode] = useState<SidebarMode>('open');
  const drawer = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    try {
      const saved = localStorage.getItem('tm-sidebar');
      if (saved === 'mini' || saved === 'closed') setSidebarMode(saved);
    } catch {}
    const desktop = window.matchMedia('(min-width: 1024px)');
    const closeDrawer = () => drawer.current?.close();
    desktop.addEventListener('change', closeDrawer);
    return () => desktop.removeEventListener('change', closeDrawer);
  }, []);
  function changeSidebarMode(mode: SidebarMode) {
    try {
      localStorage.setItem('tm-sidebar', mode);
    } catch {}
    setSidebarMode(mode);
  }

  const activeHref = pathname === '/monitor' && hash === '#wallet-radar' ? pathname + hash : pathname;
  const navigation = (mobile: boolean) => {
    const mini = !mobile && sidebarMode === 'mini';
    const tabIndex = !mobile && sidebarMode === 'closed' ? -1 : undefined;
    return (
      <>
        <div className="tm-nav-top">
          <Link
            href="/"
            aria-label="Token Monitor home"
            tabIndex={tabIndex}
            title={mini ? 'Token Monitor home' : undefined}
            onClick={() => drawer.current?.close()}
            className="tm-nav-brand"
          >
            <span className="tm-brand-icon" aria-hidden="true" />
            <span className="tm-nav-label text-[17px] font-bold text-white">
              Token <span className="text-terminal-accent">Monitor</span>
            </span>
          </Link>

          {mobile && (
            <button type="button" className="nav-toggle grid" aria-label="Close navigation" onClick={() => drawer.current?.close()}>
              <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 6l12 12M6 18L18 6" />
              </svg>
            </button>
          )}
        </div>
        <nav aria-label="Main navigation" className="tm-nav-list">
          {navSections.map((section) => (
            <div key={section.label} className="tm-nav-section" role="group" aria-label={section.label}>
              <div className="tm-nav-section-title" aria-hidden="true">
                {section.label}
              </div>
              {section.items.map(([label, href]) => {
                const active = href === activeHref;
                return (
                  <Link
                    prefetch={false}
                    aria-current={active ? 'page' : undefined}
                    tabIndex={tabIndex}
                    title={mini ? label : undefined}
                    onClick={() => {
                      if (mobile) drawer.current?.close();
                      setHash(href.includes('#') ? '#' + href.split('#')[1] : '');
                    }}
                    key={label}
                    href={href}
                    className="tm-nav-link"
                  >
                    <HeroIcon name={icons[label] ?? 'DocumentChartBar'} />
                    <span className="tm-nav-label">{label}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="tm-nav-workspace border-t border-terminal-border p-3">
          <div className="rounded-lg border border-terminal-line bg-terminal-input p-3">
            <div className="text-xs font-semibold text-white">Personal workspace</div>
            <div className="mt-1 text-[10px] leading-4 text-terminal-muted">
              Public analytics require no account.
            </div>
            <Link
              href="/watchlist"
              tabIndex={tabIndex}
              onClick={() => drawer.current?.close()}
              className="mt-3 block rounded-md bg-terminal-button px-3 py-2 text-center text-xs font-semibold text-white"
            >
              Open Watchlists
            </Link>
          </div>
        </div>
      </>
    );
  };

  return (
    <div className="tm-shell min-h-screen bg-terminal-bg text-[#e5eaf3]" data-sidebar={sidebarMode}>
      <aside
        id="desktop-nav"
        aria-hidden={sidebarMode === 'closed' ? true : undefined}
        className="tm-nav fixed z-40 hidden lg:flex lg:flex-col"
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
        {navigation(true)}
      </dialog>
      <div className="tm-content">
        <header className="sticky top-0 z-30 flex h-[68px] items-center gap-3 border-b border-terminal-border bg-terminal-side/95 px-4 backdrop-blur md:px-6">
          <div className="flex">
            <button
              type="button"
              className="nav-toggle grid lg:hidden"
              aria-label="Open navigation"
              aria-haspopup="dialog"
              aria-controls="mobile-nav"
              onClick={() => drawer.current?.showModal()}
            >
              <MenuIcon />
            </button>
            <div className="tm-nav-modes hidden lg:flex" role="group" aria-label="Sidebar layout">
              {sidebarModes.map(({ value, label, icon }) => (
                <button
                  key={value}
                  type="button"
                  className="nav-toggle"
                  aria-pressed={sidebarMode === value}
                  aria-label={label}
                  aria-controls="desktop-nav"
                  title={label}
                  onClick={() => changeSidebarMode(value)}
                >
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                    <rect x="3" y="4" width="18" height="16" rx="3" />
                    <path d={icon} />
                  </svg>
                </button>
              ))}
            </div>
          </div>
          <Link
            href="/"
            aria-label="Token Monitor home"
            className="mr-auto flex items-center gap-2 lg:hidden"
          >
            <span className="tm-brand-icon" aria-hidden="true" />
            <span className="text-sm font-bold hidden min-[470px]:inline">Token Monitor</span>
          </Link>
          <WorkspaceSearch />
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
