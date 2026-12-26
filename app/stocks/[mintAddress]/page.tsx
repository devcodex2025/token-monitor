import type { Metadata } from 'next';
import Client from './Client';

export const metadata: Metadata = {
  robots: { index: false, follow: true },
};

export default async function Page({ params }: { params: Promise<{ mintAddress: string }> }) {
  return <Client params={await params} />;
}
