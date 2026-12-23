'use client';

import DashboardShell from '@/components/DashboardShell';

export default function StockDivergencePage() {
  return (
    <DashboardShell title="Price Divergence">
      <main className="min-h-screen p-4 md:p-6">
        <div className="mx-auto max-w-[1500px] space-y-5">
          <header>
            <p className="text-xs uppercase tracking-[0.16em] text-terminal-accent">
              Tokenized Assets
            </p>
            <h1 className="mt-1 text-2xl font-bold text-white">Price Divergence</h1>
            <p className="mt-2 text-sm text-[#8e9db1]">
              Divergence is available only for synchronized, normalized token and reference quotes.
            </p>
          </header>

          <section className="grid gap-4 md:grid-cols-3">
            {[
              ['Tokenized price', 'N/A'],
              ['Normalized reference', 'N/A'],
              ['Premium / discount', 'Unavailable'],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-terminal-border bg-terminal-panel p-4">
                <div className="text-[11px] uppercase text-terminal-muted">{label}</div>
                <div className="mt-2 font-mono text-lg font-bold text-white">{value}</div>
              </div>
            ))}
          </section>

          <section className="rounded-lg border border-[#503f20] bg-[#18150e] p-6">
            <h2 className="font-semibold text-[#e1bf67]">Equity reference feed unavailable</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-[#b2a98f]">
              This module blocks dependent calculations until a licensed, timestamped equity feed
              is configured. Outside regular trading sessions, last close will not be presented
              as live divergence. Formula:
              {' '}<code>(token price / normalized reference price - 1) × 100%</code>
            </p>
          </section>

          <footer className="text-xs text-terminal-muted">
            Source status: CoinGecko onchain data may be available; equity feed unavailable.
          </footer>
        </div>
      </main>
    </DashboardShell>
  );
}
