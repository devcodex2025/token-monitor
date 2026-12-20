import { pageMetadata } from '@/lib/search';
import SearchGraph from '@/components/SearchGraph';
import Workspace from './Workspace';
export const metadata = pageMetadata('/analytics/discovery');

export default function Page() {
  return (
    <>
      <SearchGraph path="/analytics/discovery" />
      <Workspace />
    </>
  );
}
