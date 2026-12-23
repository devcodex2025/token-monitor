import type { Metadata } from 'next';
import DashboardShell from '@/components/DashboardShell';
import PortfolioTracker from '@/components/PortfolioTracker';

export const metadata: Metadata = {
  title: 'Solana Portfolio Tracker | Token Monitor',
  description: 'Simulate paper portfolio orders with simulated USDC balances. Personal workspace; not indexed.',
  robots: { index: false, follow: true },
};

export default function PortfolioTrackerPage() {
  return (
    <DashboardShell title="Portfolio Tracker">
      <PortfolioTracker />
    </DashboardShell>
  );
}
