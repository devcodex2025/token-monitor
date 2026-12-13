import { origin } from '@/lib/search';
import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import './commerce.css';
import './orange.css';
import SolanaWalletProvider from '@/components/SolanaWalletProvider';
import AuthProvider from '@/components/AuthProvider';

const inter = Inter({ subsets: ['latin', 'cyrillic'] });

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
        <AuthProvider>
          <SolanaWalletProvider>{children}</SolanaWalletProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
