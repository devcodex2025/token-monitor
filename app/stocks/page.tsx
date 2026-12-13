import { pageMetadata } from '@/lib/search';
import SearchGraph from '@/components/SearchGraph';
import DashboardShell from '@/components/DashboardShell';
import TokenizedStocksModule from '@/components/TokenizedStocksModule';

export const metadata = pageMetadata('/stocks');

export default function StocksRoutePage() {
  return (
    <>
      <SearchGraph path="/stocks" />
      <DashboardShell title="Tokenized Stocks">
        <TokenizedStocksModule />
      </DashboardShell>
    </>
  );
}
