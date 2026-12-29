import { origin } from '@/lib/search';
import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import './commerce.css';
import './orange.css';
import './workspace.css';
import './design.css';
import SolanaWalletProvider from '@/components/SolanaWalletProvider';
import AuthProvider from '@/components/AuthProvider';
import GoogleAnalytics from '@/components/GoogleAnalytics';

const inter = Inter({ subsets: ['latin', 'cyrillic'], display: 'swap' });

export const metadata: Metadata = {
  metadataBase: new URL(origin),
  // Only reviewed public pages opt in. Personal, shared and unverified views stay out.
  robots: { index: false, follow: true },
  verification: { google: process.env.GOOGLE_SITE_VERIFICATION || undefined },
  title: 'Token Monitor | Solana workspace',
  description:
    'Real-time Solana token monitoring, early accumulation signals, and wallet liquidity risk audits.',
  icons: {
    icon: '/favicon.ico',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const measurementId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim();
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{if(localStorage.getItem('tm-theme')==='orange')document.documentElement.dataset.theme='orange'}catch{}",
          }}
        />
      </head>
      <body id="top" className={inter.className}>
        {measurementId && process.env.VERCEL_ENV !== 'preview' && <GoogleAnalytics measurementId={measurementId} />}
        <AuthProvider>
          <SolanaWalletProvider>{children}</SolanaWalletProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
