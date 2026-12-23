import UnavailableFeature from '@/components/UnavailableFeature';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  robots: { index: false, follow: true },
};


export default function Page() {
  return <UnavailableFeature title='TradFi vs DeFi' dependency='Comparison requires a licensed, timestamped traditional-equity reference feed, which is not configured.' />;
}
