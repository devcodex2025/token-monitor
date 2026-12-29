import { AnalyticsView } from '@/components/AnalyticsView';
import StockSample from '../StockSample';
import Client from './Client';

export const metadata = { title: 'Price divergence | Token Monitor', robots: { index: false, follow: true } };

export default async function Page({ searchParams: query }: { searchParams: Promise<{ mint?: string }> }) {
  const searchParams = await query;
  return (
    <AnalyticsView title="Price divergence" section="Tokenized assets" description="Compare historical token and equity closes. Premium or discount equals (token price / normalized reference − 1) × 100%.">
      <StockSample mint={searchParams.mint} View={Client} />
    </AnalyticsView>
  );
}
