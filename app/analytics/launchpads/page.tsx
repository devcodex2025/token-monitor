import UnavailableFeature from '@/components/UnavailableFeature';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  robots: { index: false, follow: true },
};


export default function Page() {
  return <UnavailableFeature title='Launchpads' dependency='Launchpad-wide coverage and classification have not yet been verified against the provider data.' />;
}
