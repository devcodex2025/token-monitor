import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import SolanaWalletProvider from '@/components/SolanaWalletProvider';
import AuthProvider from '@/components/AuthProvider';

const inter = Inter({ subsets: ['latin', 'cyrillic'] });

export const metadata: Metadata = {
  title: 'Token Monitor — Live Trades, Early Radar & Wallet Radar',
  description:
    'Real-time Solana token monitoring, early accumulation signals, and wallet liquidity risk audits.',
  icons: {
    icon: '/favicon.ico',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className={inter.className}>
        <AuthProvider>
          <SolanaWalletProvider>{children}</SolanaWalletProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
