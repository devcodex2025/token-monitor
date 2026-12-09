import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import SolanaWalletProvider from '@/components/SolanaWalletProvider';

const inter = Inter({ subsets: ['latin', 'cyrillic'] });

export const metadata: Metadata = {
  title: 'Pump.fun Token Monitor',
  description: 'Real-time token transaction monitoring for Pump.fun',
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
        <SolanaWalletProvider>{children}</SolanaWalletProvider>
      </body>
    </html>
  );
}
