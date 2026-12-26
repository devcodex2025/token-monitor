'use client';

import React, { useMemo } from 'react';
import {
  ConnectionProvider,
  WalletProvider,
} from '@solana/wallet-adapter-react';
import { WalletModalProvider } from '@solana/wallet-adapter-react-ui';
import { PhantomWalletAdapter } from '@solana/wallet-adapter-phantom';
import { SolflareWalletAdapter } from '@solana/wallet-adapter-solflare';
import { clusterApiUrl } from '@solana/web3.js';
import '@solana/wallet-adapter-react-ui/styles.css';

// Adapter packages can bundle a slightly newer @types/react ReactNode than React 18's local types
const SafeConnectionProvider =
  ConnectionProvider as unknown as React.ComponentType<{
    endpoint: string;
    children: React.ReactNode;
  }>;
const SafeWalletProvider = WalletProvider as unknown as React.ComponentType<{
  wallets: unknown[];
  autoConnect?: boolean;
  children: React.ReactNode;
}>;
const SafeWalletModalProvider =
  WalletModalProvider as unknown as React.ComponentType<{
    children: React.ReactNode;
  }>;

export default function SolanaWalletProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const endpoint = useMemo(
    () =>
      process.env.NEXT_PUBLIC_SOLANA_RPC_URL?.trim() ||
      clusterApiUrl('mainnet-beta'),
    []
  );

  // Backpack & modern extensions auto-register via Wallet Standard;
  // Phantom & Solflare adapters are explicitly included for broad compatibility.
  const wallets = useMemo(
    () => [new PhantomWalletAdapter(), new SolflareWalletAdapter()],
    []
  );

  return (
    <SafeConnectionProvider endpoint={endpoint}>
      <SafeWalletProvider wallets={wallets} autoConnect>
        <SafeWalletModalProvider>{children}</SafeWalletModalProvider>
      </SafeWalletProvider>
    </SafeConnectionProvider>
  );
}
