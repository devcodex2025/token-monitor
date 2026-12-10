import DashboardShell from '@/components/DashboardShell';
import DemoPortfolioModule from '@/components/DemoPortfolioModule';

export default function StockPortfolioPage() {
  return (
    <DashboardShell title="Stock Demo Portfolio">
      <DemoPortfolioModule type="stocks" />
    </DashboardShell>
  );
}
