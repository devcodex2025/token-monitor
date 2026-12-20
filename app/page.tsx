import { pageMetadata } from '@/lib/search';
import SearchGraph from '@/components/SearchGraph';
import Workspace from './Workspace';
export const metadata = pageMetadata('/');

export default function Page() {
  return (
    <>
      <SearchGraph path="/" />
      <Workspace />
    </>
  );
}
