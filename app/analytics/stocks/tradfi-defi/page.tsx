import { AnalyticsView } from '@/components/AnalyticsView';
import StockSample from '../StockSample';
import Client from './Client';

export const metadata = { title: 'TradFi vs DeFi | Token Monitor', robots: { index: false, follow: true } };

export default async function Page({ searchParams: query }: { searchParams: Promise<{ mint?: string }> }) {
  const searchParams = await query;
  return (
    <AnalyticsView title="TradFi vs DeFi" section="Tokenized assets" description="Compare price returns for the token and the underlying equity over exactly the same interval. Each return uses (ending price / starting price − 1) × 100%.">
      <StockSample mint={searchParams.mint} View={Client} />
    </AnalyticsView>
  );
}
