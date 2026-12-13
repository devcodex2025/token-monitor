import DashboardShell from '@/components/DashboardShell';
import { getAuthenticatedUser } from '@/lib/getAuthenticatedUser';
import { listStockWatchlistItems, listStockAlerts } from '@/lib/stocksDb';
import { mergePersonalGuest } from '@/lib/personalOwner';
import { cookies } from 'next/headers';
import { listFavorites } from '@/lib/authDb';
import { listUserPortfolios } from '@/lib/portfolioDb';

export const dynamic = 'force-dynamic';

export default async function AccountPage() {
  const user = await getAuthenticatedUser();
  if (user) await mergePersonalGuest(cookies().get('tm_personal_owner')?.value, user.id);
  const ownerId = user ? `user:${user.id}` : null;
  const saved = ownerId ? (await listStockWatchlistItems(ownerId)).length : null;
  const alerts = ownerId ? (await listStockAlerts(ownerId)).length : null;
  return (
    <DashboardShell title="My Dashboard">
      <main className="min-h-screen p-4 md:p-6">
        <div className="mx-auto max-w-[1500px] space-y-5">
          <header>
            <p className="text-xs uppercase tracking-[0.16em] text-terminal-accent">Personal</p>
            <h1 className="mt-1 text-2xl font-bold text-white">My Dashboard</h1>
          </header>
          {user ? (
            <>
              <p className="text-sm text-terminal-secondary">Signed in as {user.displayName || user.email || user.walletAddress || user.provider} · {user.provider}</p>
              <section className="grid gap-4 md:grid-cols-3">
                {[
                  ['Synced favorites', String((await listFavorites(user.id)).length)],
                  ['Saved tokenized stocks', String(saved)],
                  ['Demo portfolios', String((await listUserPortfolios(user.id)).length)],
                  ['Alert definitions', String(alerts)],
                  ['Recent research', 'Unavailable'],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-lg border border-terminal-border bg-terminal-panel p-4">
                    <div className="text-[11px] uppercase text-terminal-muted">{label}</div>
                    <div className="mt-2 font-mono text-lg font-bold text-white">{value}</div>
                  </div>
                ))}
              </section>
              <p className="text-sm text-terminal-secondary">Price alerts are checked by the running server and while the Alerts page is open. Serverless background checks are not guaranteed. Research history is not collected.</p>
            </>
          ) : (
            <section className="rounded-lg border border-[#503f20] bg-[#18150e] p-6">
              <h2 className="font-semibold text-[#e1bf67]">Guest dashboard</h2>
              <p className="mt-2 text-sm leading-6 text-[#b2a98f]">Sign in to view account-owned tokenized stocks and alert definitions. Guest favorites remain in this browser.</p>
            </section>
          )}
          <a href="/alerts" className="mr-3 inline-block rounded-md border border-terminal-outline px-4 py-2 text-xs font-semibold text-terminal-link">Open Alerts</a>
          <a href="/watchlist" className="inline-block rounded-md bg-terminal-button px-4 py-2 text-xs font-semibold text-white">Open Watchlist</a>
        </div>
      </main>
    </DashboardShell>
  );
}
