import UnavailableFeature from '@/components/UnavailableFeature';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  robots: { index: false, follow: true },
};


export default function Page() {
  return <UnavailableFeature title='Narratives' dependency='Narrative classification requires a validated model and supporting market data; no model is configured.' />;
}
