import type { Metadata } from 'next';

export const metadata: Metadata = {
  robots: { index: false, follow: true },
  title: 'Token Monitor — personal page',
};

export default function PersonalLayout({ children }: { children: React.ReactNode }) {
  return children;
}
