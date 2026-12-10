'use client';

import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';

const tabs = ['Stocks', 'ETFs', 'Commodities', 'Other RWA'];

export default function StocksPage() {
  const [tab, setTab] = useState('Stocks');
  const [search, setSearch] = useState('');

  return (
    <DashboardShell title="Tokenized Assets">
      <main className="min-h-screen p-4 md:p-6">
        <div className="mx-auto max-w-[1500px] space-y-5">
          <header>
            <p className="text-xs uppercase tracking-[0.16em] text-[#59a7ff]">
              Tokenized Assets
            </p>
            <h1 className="mt-1 text-2xl font-bold text-white">Stocks &amp; ETFs</h1>
            <p className="mt-2 text-sm text-[#8e9db1]">
              Verified Solana token mappings only. A tokenized listing is not direct equity ownership.
            </p>
          </header>

          <div className="flex flex-col gap-3 rounded-lg border border-[#1b2b3f] bg-[#101827] p-3 md:flex-row md:items-center">
            <div className="flex gap-1 rounded-md bg-[#0a101a] p-1">
              {tabs.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setTab(item)}
                  className={`rounded px-3 py-2 text-xs ${
                    tab === item
                      ? 'bg-[#1d63bd] text-white'
                      : 'text-[#8b99ab] hover:text-white'
                  }`}
                >
                  {item}
                </button>
              ))}
            </div>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search ticker, mint, or issuer..."
              className="h-10 flex-1 rounded-md border border-[#23344a] bg-[#0a101a] px-3 text-sm text-white"
            />
          </div>

          <section className="overflow-hidden rounded-lg border border-[#1b2b3f] bg-[#101827]">
            <div className="border-b border-[#1b2b3f] px-4 py-3 text-sm font-semibold text-white">
              {tab}
            </div>
            <div className="p-10 text-center">
              <div className="mx-auto max-w-xl rounded-lg border border-[#503f20] bg-[#211b10] px-5 py-6">
                <div className="text-sm font-semibold text-[#e1bf67]">
                  Insufficient verified asset mappings
                </div>
                <p className="mt-2 text-xs leading-5 text-[#a99a78]">
                  No asset is listed until mint, issuer, underlying ticker, exchange,
                  currency, and equity-feed mapping have been verified. This prevents
                  symbol-only or cross-issuer confusion.
                </p>
              </div>
            </div>
          </section>

          <footer className="flex flex-wrap justify-between gap-2 text-xs text-[#718096]">
            <span>Market &amp; Onchain Data powered by CoinGecko API</span>
            <span>Equity feed: unavailable · No direct ownership claim</span>
          </footer>
        </div>
      </main>
    </DashboardShell>
  );
}
