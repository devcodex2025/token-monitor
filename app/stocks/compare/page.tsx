import { pageMetadata } from '@/lib/search';
import SearchGraph from '@/components/SearchGraph';
import Workspace from './Workspace';
export const metadata = pageMetadata('/stocks/compare');

export default function Page() {
  return (
    <>
      <SearchGraph path="/stocks/compare" />
      <Workspace />
    </>
  );
}
