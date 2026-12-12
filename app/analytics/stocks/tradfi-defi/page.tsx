import UnavailableFeature from '@/components/UnavailableFeature';

export default function Page() {
  return <UnavailableFeature title='TradFi vs DeFi' dependency='Comparison requires a licensed, timestamped traditional-equity reference feed, which is not configured.' />;
}
