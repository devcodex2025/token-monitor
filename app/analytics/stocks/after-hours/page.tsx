import { AnalyticsView } from '@/components/AnalyticsView';
import StockSample from '../StockSample';
import Client from './Client';

export const metadata = { title: 'After-hours activity | Token Monitor', robots: { index: false, follow: true } };

export default function Page({ searchParams }: { searchParams: { mint?: string } }) {
  return (
    <AnalyticsView title="After-hours activity" section="Tokenized assets" description="Measure token trading between the scheduled New York close and the next core open, including holidays and weekends.">
      <StockSample mint={searchParams.mint} View={Client} />
    </AnalyticsView>
  );
}
