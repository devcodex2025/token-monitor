import DashboardShell from '@/components/DashboardShell';

export default function AccountPage() {
  return (
    <DashboardShell title="My Dashboard">
      <main className="min-h-screen p-4 md:p-6">
        <div className="mx-auto max-w-[1500px] space-y-5">
          <header>
            <p className="text-xs uppercase tracking-[0.16em] text-[#59a7ff]">Personal</p>
            <h1 className="mt-1 text-2xl font-bold text-white">My Dashboard</h1>
          </header>

          <section className="grid gap-4 md:grid-cols-3">
            {[
              ['Saved assets', '0'],
              ['Active alerts', 'Not configured'],
              ['Recent research', '0'],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-[#1b2b3f] bg-[#101827] p-4">
                <div className="text-[11px] uppercase text-[#718096]">{label}</div>
                <div className="mt-2 font-mono text-lg font-bold text-white">{value}</div>
              </div>
            ))}
          </section>

          <section className="rounded-lg border border-[#503f20] bg-[#18150e] p-6">
            <h2 className="font-semibold text-[#e1bf67]">Guest dashboard</h2>
            <p className="mt-2 text-sm leading-6 text-[#b2a98f]">
              Public analytics remain available without login. Persistent cross-device
              watchlists require F29 authentication and F30 server storage, which are not
              configured yet.
            </p>
            <a href="/watchlist" className="mt-4 inline-block rounded-md bg-[#1f63d3] px-4 py-2 text-xs font-semibold text-white">
              Open Guest Watchlist
            </a>
          </section>
        </div>
      </main>
    </DashboardShell>
  );
}
