import Link from 'next/link';
import { cookies } from 'next/headers';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import DashboardShell from '@/components/DashboardShell';
import AccountSignIn from '@/components/AccountSignIn';
import HeroIcon from '@/components/HeroIcon';
import PortfolioSummary from '@/components/PortfolioSummary';
import { getAuthenticatedUser } from '@/lib/getAuthenticatedUser';
import { listStockWatchlistItems, listStockAlerts } from '@/lib/stocksDb';
import { mergePersonalGuest } from '@/lib/personalOwner';
import { listFavorites } from '@/lib/authDb';
import { listUserPortfolios, listPortfolioPositions, listPortfolioSnapshots } from '@/lib/portfolioDb';
import { membership } from '@/lib/entitlements';
import { plans } from '@/lib/plans';
import { discoverTokenizedStocks } from '@/lib/tokenizedStocks';
import AssetLogo from '@/components/AssetLogo';
import { PieChart } from '@/components/bklit/charts/pie-chart';
import { PieSlice } from '@/components/bklit/charts/pie-slice';

export const dynamic = 'force-dynamic';

const portfolioTypes = [
  { type: 'stocks', title: 'Tokenized stocks', description: 'Simulate positions in tokenized stocks and ETFs.', icon: 'BuildingLibrary' },
  { type: 'crypto', title: 'Solana tokens', description: 'Test strategies with Solana tokens and virtual cash.', icon: 'Briefcase' },
] as const;
const cash = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const card = 'rounded-xl border border-terminal-border bg-terminal-panel';
const action = 'inline-flex items-center gap-2 rounded-lg bg-terminal-tint px-3 py-2 text-sm font-semibold text-terminal-link hover:bg-terminal-hover';

export default async function AccountPage() {
  const session = await getServerSession(authOptions);
  if (session?.user && !session.user.id) return <DashboardShell title="My Dashboard"><main className="mx-auto min-h-screen max-w-[1100px] p-4 sm:p-6"><p role="alert" className="border border-terminal-border bg-terminal-panel p-4 text-sm text-terminal-secondary">Your session is missing an account ID. Sign out and sign in again to access your account.</p></main></DashboardShell>;
  const user = await getAuthenticatedUser();
  if (user) await mergePersonalGuest((await cookies()).get('tm_personal_owner')?.value, user.id);
  const data = user ? await Promise.all([
    listUserPortfolios(user.id), membership(user.id), listFavorites(user.id),
    listStockWatchlistItems(`user:${user.id}`), listStockAlerts(`user:${user.id}`),
  ]) : null;
  const verifiedStocks = user && data?.[3].length
    ? await discoverTokenizedStocks().then((result) => result.assets.filter((asset) => data[3].some((saved) => saved.mintAddress === asset.mintAddress)).slice(0, 4)).catch(() => [])
    : [];

  const portfolioDetails = data
    ? await Promise.all(data[0].map(async (portfolio) => ({
      portfolio,
      positions: await listPortfolioPositions(portfolio.id),
      snapshots: await listPortfolioSnapshots(portfolio.id, 180),
    })))
    : [];

  const initials = user
    ? (user.displayName || user.email || '?').split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
    : null;
  const mixColors = ['var(--bright)', '#72a7ef'];

  return (
    <DashboardShell title="My Dashboard">
      <main className="mx-auto min-h-screen max-w-[1340px] space-y-6 p-4 sm:p-6 xl:p-8">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-terminal-border pb-6">
          <div className="flex min-w-0 items-center gap-4">
            {user?.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={user.avatarUrl} alt="" className="h-14 w-14 shrink-0 rounded-full object-cover ring-2 ring-terminal-outline" />
            ) : (
              <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-terminal-tint text-lg font-semibold text-terminal-link ring-2 ring-terminal-outline">
                {initials || '?'}
              </span>
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-terminal-muted">Account</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-white">My workspace</h1>
              <p className="mt-2 break-words text-sm text-terminal-secondary">
                {user ? user.displayName || user.email || 'Signed in with Solana' : 'Sign in to manage your demo portfolios, watchlists and alerts.'}
              </p>
            </div>
          </div>
          {data && (
            <div className="space-y-2 sm:text-right">
              <p className="text-sm font-semibold text-white">{plans[data[1].plan].name} plan</p>
              {data[1].until && <p className="text-xs text-terminal-secondary">Active until {new Date(data[1].until).toLocaleDateString('en-GB', { timeZone: 'UTC' })}</p>}
              {data[1].source === 'grant' && <p className="text-xs text-terminal-secondary">Administrator access</p>}
              <div className="flex flex-wrap gap-3 sm:justify-end"><Link href="/account/settings" className="text-sm text-terminal-link hover:underline">Account settings</Link><Link href="/pricing" className="text-sm text-terminal-link hover:underline">View plans</Link></div>
            </div>
          )}
          {!user && <AccountSignIn />}
        </header>

        <section aria-labelledby="account-portfolios-title" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-terminal-border pb-3">
            <div><p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-terminal-link">Personal workspace</p><h2 id="account-portfolios-title" className="mt-1 text-xl font-semibold tracking-tight text-white">Demo portfolios</h2><p className="mt-1 text-sm text-terminal-secondary">Virtual USD balances, saved positions and trade history.</p></div>
            <Link href="/portfolios" className={`${action} mb-0.5`}>Open portfolio workspace <HeroIcon name="ArrowUpRight" /></Link>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {portfolioTypes.map(({ type, title, description, icon }) => {
              const detail = portfolioDetails.find((item) => item.portfolio.portfolioType === type);
              const portfolio = detail?.portfolio;
              const path = `/portfolios/${type}`;
              return (
                <article key={type} className={`${card} min-w-0 flex flex-col gap-4 p-5`}>
                  <div className="flex items-start gap-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-terminal-tint text-terminal-link"><HeroIcon name={icon} /></span>
                    <div>
                      <h3 className="font-semibold text-white">{title}</h3>
                      <p className="mt-1 text-sm text-terminal-secondary">{description}</p>
                    </div>
                  </div>
                  {portfolio && (
                    <>
                      <div className="flex items-center justify-between gap-3 border-b border-terminal-border pb-3">
                        <span className="text-sm text-terminal-secondary">Virtual cash</span>
                        <span className="font-mono font-semibold text-white">{cash.format(Number(portfolio.cashBalanceCents) / 100)}</span>
                      </div>
                      <PortfolioSummary initialCapitalCents={portfolio.initialCapitalCents} portfolioType={type} cashBalanceCents={portfolio.cashBalanceCents} positions={detail?.positions ?? []} snapshots={detail?.snapshots ?? []} />
                    </>
                  )}
                  <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-terminal-link">
                    <Link href={path} className={action}>{portfolio ? 'Open portfolio' : user ? 'Create portfolio' : 'View demo portfolio'}</Link>
                    {portfolio && (
                      <>
                        <Link href={'/account/buy?portfolio='+type} className={action}>Buy in One Click</Link>
                        <Link href={`${path}/history`} className="hover:underline">History</Link>
                        <Link href={`${path}/analytics`} className="hover:underline">Analytics</Link>
                        <Link href={`${path}#json-import`} className="hover:underline">JSON import <span className="text-xs text-terminal-muted">· Premium</span></Link>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <section aria-labelledby="account-stocks-title" className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(260px,0.8fr)]">
          <div className={`${card} overflow-hidden`}>
            <header className="flex items-center justify-between gap-3 border-b border-terminal-border px-4 py-3"><div><p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-terminal-link">Solana assets</p><h2 id="account-stocks-title" className="mt-1 font-semibold text-white">Tokenized stocks</h2></div><Link href="/stocks" className="inline-flex items-center gap-1 text-xs font-semibold text-terminal-link hover:underline">Browse directory <HeroIcon name="ArrowUpRight" /></Link></header>
            {verifiedStocks.length ? <ul className="divide-y divide-terminal-border/70">{verifiedStocks.map((stock) => <li key={stock.mintAddress}><Link href={`/stocks/${encodeURIComponent(stock.mintAddress)}`} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-terminal-side"><AssetLogo src={stock.logoUrl} symbol={stock.tokenTicker} size={36} fallback={`/api/stocks/logo/${encodeURIComponent(stock.tokenTicker)}`} /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-white">{stock.companyName}</span><span className="text-xs text-terminal-secondary">${stock.underlyingTicker} <span className="font-mono text-terminal-link">· {stock.tokenTicker}</span></span></span><HeroIcon name="ArrowRight" /></Link></li>)}</ul> : <div className="px-4 py-5"><p className="text-sm text-terminal-secondary">{user ? (data?.[3].length ? 'Your saved stocks are temporarily unavailable.' : 'Save verified tokenized stocks to keep them close to your portfolio.') : 'Sign in to save tokenized stocks alongside your portfolio.'}</p><Link href="/stocks" className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-terminal-link">Explore verified stocks <HeroIcon name="ArrowUpRight" /></Link></div>}
          </div>
          <div className={`${card} flex flex-col gap-3 p-4 sm:p-5`}><div><p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-terminal-link">Portfolio mix</p><h2 className="mt-1 font-semibold text-white">Virtual balance at a glance</h2></div>{portfolioDetails.length ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2">{portfolioDetails.map(({portfolio,positions,snapshots}) => { const latest=snapshots[0]; const cashValue=Number(latest?.cashBalanceCents ?? portfolio.cashBalanceCents); const positionValue=latest ? Number(latest.positionsValueCents) : positions.length===0 ? 0 : null; const total=positionValue===null ? null : cashValue+positionValue; const mix=total===null || positionValue===null ? [] : [{label:'Cash',value:cashValue},{label:'Positions',value:positionValue}].filter(item=>item.value>0); return <article key={portfolio.id} className="flex items-center gap-3 border-t border-terminal-border pt-3"><Link href={`/portfolios/${portfolio.portfolioType}`} className="shrink-0" aria-label={`Open ${portfolio.portfolioType} demo portfolio`}><PieChart data={mix.map((item,index)=>({...item,color:mixColors[index]}))} size={76} innerRadius={18} padAngle={0.035} cornerRadius={3}>{mix.map((item,index)=><PieSlice key={item.label} index={index} animate={false} hoverEffect="grow" />)}</PieChart></Link><div className="min-w-0"><Link href={`/portfolios/${portfolio.portfolioType}`} className="text-sm font-semibold text-white hover:text-terminal-link">{portfolio.portfolioType==='stocks'?'Stock portfolio':'Crypto portfolio'}</Link><p className="mt-1 font-mono text-sm text-terminal-secondary">{total===null?'Value unavailable':cash.format(total/100)}</p><div className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-terminal-muted">{mix.map((item,index)=><span key={item.label}><span className="mr-1 inline-block h-2 w-2 rounded-full" style={{background:mixColors[index]}} />{item.label} {total ? `${(item.value/total*100).toFixed(0)}%` : 'N/A'}</span>)}</div></div></article>; })}</div> : <p className="py-3 text-sm text-terminal-secondary">Your saved portfolio allocation appears here.</p>}<div className="flex flex-wrap gap-2 text-xs text-terminal-secondary"><span className="rounded-md border border-terminal-border bg-terminal-side px-2.5 py-2">{data?.[0].length ?? 0} portfolios</span><span className="rounded-md border border-terminal-border bg-terminal-side px-2.5 py-2">{data?.[2].length ?? 0} saved tokens</span><span className="rounded-md border border-terminal-border bg-terminal-side px-2.5 py-2">{data?.[3].length ?? 0} saved stocks</span></div></div>
        </section>

        <section aria-labelledby="account-tools-title" className="space-y-3">
          <h2 id="account-tools-title" className="text-lg font-semibold text-white">Tracking and alerts</h2>
          <div className="grid gap-x-8 sm:grid-cols-2">
            {([
              { title: 'Portfolio Tracker', path: '/portfolios/tracker', detail: 'Track balances and market value from an existing Solana wallet', icon: 'wallet' },
              { title: 'Watchlists', path: '/watchlist', detail: data ? `${data[2].length} synced favorites · ${data[3].length} saved stocks` : 'Open your saved assets', icon: 'star' },
              { title: 'Price alerts', path: '/alerts', detail: data ? `${data[4].length} alert definitions` : 'View and manage price alerts', icon: 'bell' },
              { title: 'Smart Money', path: '/smart-money', detail: 'Follow wallets and review their recent activity', icon: 'flame' },
            ] as const).map(({ title, path, detail, icon }) => (
              <Link key={path} href={path} className="flex min-w-0 items-center gap-3 border-b border-terminal-border py-4 hover:bg-terminal-side">
                <span className="shrink-0 text-terminal-link"><HeroIcon name={icon} /></span>
                <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-white">{title}</span><span className="mt-1 block text-xs text-terminal-secondary">{detail}</span></span>
                <span className="shrink-0 text-terminal-muted"><HeroIcon name="ArrowUpRight" /></span>
              </Link>
            ))}
          </div>
        </section>
      </main>
    </DashboardShell>
  );
}
