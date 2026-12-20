import type { Metadata } from 'next';
import DashboardShell from '@/components/DashboardShell';
import PortfolioTracker from '@/components/PortfolioTracker';

export const metadata: Metadata = { title: 'Solana Portfolio Tracker | Token Monitor' };

export default function PortfolioTrackerPage() {
  return (
    <DashboardShell title="Portfolio Tracker">
      <PortfolioTracker />
    </DashboardShell>
  );
}
