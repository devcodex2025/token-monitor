import { pageMetadata } from '@/lib/search';
import SearchGraph from '@/components/SearchGraph';
import TokenMonitorApp from '@/components/TokenMonitorApp';

export const metadata = pageMetadata('/monitor');

export default function Home() {
  return (
    <>
      <SearchGraph path="/monitor" />
      <TokenMonitorApp />
    </>
  );
}
