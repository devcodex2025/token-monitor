import DashboardShell from '@/components/DashboardShell';
import DemoPortfolioModule from '@/components/DemoPortfolioModule';

export default function CryptoPortfolioPage() {
  return (
    <DashboardShell title="Crypto Demo Portfolio">
      <DemoPortfolioModule type="crypto" />
    </DashboardShell>
  );
}
