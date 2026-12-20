import { pageMetadata } from '@/lib/search';
import SearchGraph from '@/components/SearchGraph';
import TokenMonitorApp from '@/components/TokenMonitorApp';

export const metadata = pageMetadata('/analytics');

export default function AnalyticsPage() {
  return (
    <>
      <SearchGraph path="/analytics" />
      <TokenMonitorApp initialTab="analytics" />
    </>
  );
}
