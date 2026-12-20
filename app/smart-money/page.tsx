import DashboardShell from '@/components/DashboardShell';
import SearchGraph from '@/components/SearchGraph';
import SmartMoneyTracker from '@/components/SmartMoneyTracker';
import { pageMetadata } from '@/lib/search';

export const metadata = pageMetadata('/smart-money');

export default function SmartMoneyPage() {
  return (
    <>
      <SearchGraph path="/smart-money" />
      <DashboardShell title="Smart Money">
        <div className="mx-auto max-w-[1500px] space-y-5 px-3 py-5 sm:px-6 sm:py-7">
          <header>
            <h1 className="text-2xl font-bold text-terminal-text sm:text-3xl">Solana Smart Money Wallet Tracker</h1>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-terminal-muted">
              See what public-label Solana wallets sent and received in recent swaps, inspect their reported holdings, and sign in to follow wallets across devices.
            </p>
            <p className="mt-2 text-xs text-terminal-muted">Wallet labels come from public profiles. The people behind them are unverified.</p>
          </header>
          <SmartMoneyTracker />
        </div>
      </DashboardShell>
    </>
  );
}
