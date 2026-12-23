import type { Metadata } from 'next';
import Client from './Client';

export const metadata: Metadata = {
  robots: { index: false, follow: true },
};

export default function Page({ params }: { params: any }) {
  return <Client params={params} />;
}
