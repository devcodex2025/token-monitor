import UnavailableFeature from '@/components/UnavailableFeature';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  robots: { index: false, follow: true },
};


export default function Page() {
  return <UnavailableFeature title='Tokenized Stock Adoption' dependency='Adoption history requires verified issuer and holder observations over time; coverage has not yet been established.' />;
}
