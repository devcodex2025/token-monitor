import { pageMetadata } from '@/lib/search';
import SearchGraph from '@/components/SearchGraph';
import TokenMonitorApp from '@/components/TokenMonitorApp';
export const metadata = pageMetadata('/early-radar');

export default function EarlyRadarPage() {
  return (
    <>
      <SearchGraph path="/early-radar" />
      <TokenMonitorApp initialTab="early-radar" />
    </>
  );
}
