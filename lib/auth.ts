import type { NextAuthOptions } from 'next-auth';
import GoogleProvider from 'next-auth/providers/google';
import CredentialsProvider from 'next-auth/providers/credentials';
import { PublicKey } from '@solana/web3.js';
import nacl from 'tweetnacl';
import bs58 from 'bs58';
import {
  consumeWalletNonce,
  upsertAuthUser,
} from '@/lib/authDb';

function googleConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID &&
    process.env.GOOGLE_CLIENT_SECRET
  );
}

export const authOptions: NextAuthOptions = {
  providers: [
    ...(googleConfigured()
      ? [
          GoogleProvider({
            clientId: process.env.GOOGLE_CLIENT_ID!,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
          }),
        ]
      : []),
    CredentialsProvider({
      id: 'wallet',
      name: 'Solana Wallet',
      credentials: {
        address: { label: 'Wallet Address', type: 'text' },
        nonce: { label: 'Nonce', type: 'text' },
        signature: { label: 'Signature', type: 'text' },
      },
      async authorize(credentials) {
        if (!credentials?.address || !credentials.nonce || !credentials.signature) {
          return null;
        }
        let publicKey: PublicKey;
        try {
          publicKey = new PublicKey(credentials.address);
          if (publicKey.toBase58() !== credentials.address) return null;
        } catch {
          return null;
        }
        const message = consumeWalletNonce(
          credentials.address,
          credentials.nonce
        );
        if (!message) return null;
        let signature: Uint8Array;
        try {
          signature = bs58.decode(credentials.signature);
        } catch {
          return null;
        }
        if (
          !nacl.sign.detached.verify(
            new TextEncoder().encode(message),
            signature,
            publicKey.toBytes()
          )
        ) {
          return null;
        }
        const user = upsertAuthUser({
          provider: 'solana',
          providerSubject: credentials.address,
          walletAddress: credentials.address,
          displayName: `${credentials.address.slice(0, 4)}...${credentials.address.slice(-4)}`,
        });
        return {
          id: user.id,
          name: user.displayName,
        };
      },
    }),
  ],
  session: {
    strategy: 'jwt',
  },
  callbacks: {
    async signIn({ user, account, profile }) {
      if (account?.provider === 'google') {
        const subject =
          typeof profile?.sub === 'string'
            ? profile.sub
            : account.providerAccountId;
        const googleUser = upsertAuthUser({
          provider: 'google',
          providerSubject: subject,
          email: user.email || null,
          displayName: user.name || null,
        });
        user.id = googleUser.id;
        return true;
      }
      return true;
    },
    async jwt({ token, user }) {
      if (user?.id) token.id = user.id;
      return token;
    },
    async session({ session, token }) {
      if (token.id) session.user.id = token.id;
      return session;
    },
  },
  pages: {
    signIn: '/portfolios',
  },
  secret: process.env.NEXTAUTH_SECRET,
};
