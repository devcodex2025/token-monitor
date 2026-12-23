import type { NextAuthOptions } from 'next-auth';
import GoogleProvider from 'next-auth/providers/google';
import CredentialsProvider from 'next-auth/providers/credentials';
import { upsertAuthUser } from '@/lib/authDb';
import { authorizeWallet } from '@/lib/walletAuth';
import { googleConfigured } from '@/lib/googleConfig';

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
        return authorizeWallet(credentials);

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
        const googleUser = await upsertAuthUser({
          provider: 'google',
          providerSubject: subject,
          email: user.email || null,
          displayName: user.name || null,
          avatarUrl: user.image || profile?.image || null,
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
