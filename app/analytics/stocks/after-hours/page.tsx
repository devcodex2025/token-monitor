'use client';

import DashboardShell from '@/components/DashboardShell';

export default function AfterHoursPage() {
  return (
    <DashboardShell title="After-Hours Intelligence">
      <main className="min-h-screen p-4 md:p-6">
        <div className="mx-auto max-w-[1500px] space-y-5">
          <header>
            <p className="text-xs uppercase tracking-[0.16em] text-terminal-accent">
              Tokenized Assets
            </p>
            <h1 className="mt-1 text-2xl font-bold text-white">After-Hours Intelligence</h1>
            <p className="mt-2 text-sm text-[#8e9db1]">
              Extended-hours research requires verified exchange calendars and synchronized feeds.
            </p>
          </header>

          <section className="grid gap-4 md:grid-cols-4">
            {[
              ['Session', 'Unknown'],
              ['N observations', '0'],
              ['Coverage', 'Insufficient'],
              ['Predictive evidence', 'Not tested'],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-terminal-border bg-terminal-panel p-4">
                <div className="text-[11px] uppercase text-terminal-muted">{label}</div>
                <div className="mt-2 font-mono text-base font-bold text-white">{value}</div>
              </div>
            ))}
          </section>

          <section className="rounded-lg border border-[#503f20] bg-[#18150e] p-6">
            <h2 className="font-semibold text-[#e1bf67]">Insufficient data</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-[#b2a98f]">
              There is no verified equity session feed or exchange-calendar history, so no
              overnight return, correlation, MAE, or directional accuracy is published.
              Corporate-action-adjusted close and stale-price rules have not yet been validated.
            </p>
          </section>
        </div>
      </main>
    </DashboardShell>
  );
}
