import UnavailableFeature from '@/components/UnavailableFeature';

export default function Page() {
  return <UnavailableFeature title='Narratives' dependency='Narrative classification requires a validated model and supporting market data; no model is configured.' />;
}
