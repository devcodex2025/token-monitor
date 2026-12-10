import DashboardShell from '@/components/DashboardShell';
import TokenizedStocksModule from '@/components/TokenizedStocksModule';

export default function StocksRoutePage() {
  return (
    <DashboardShell title="Tokenized Stocks">
      <TokenizedStocksModule />
    </DashboardShell>
  );
}
