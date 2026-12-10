import DashboardShell from '@/components/DashboardShell';
import TokenizedStocksModule from '@/components/TokenizedStocksModule';

export default function StocksPage() {
  return (
    <DashboardShell title="Tokenized Assets">
      <TokenizedStocksModule />
    </DashboardShell>
  );
}
