import { PublicKey } from '@solana/web3.js';
import nacl from 'tweetnacl';
import bs58 from 'bs58';
import { consumeWalletNonce, upsertAuthUser } from '@/lib/authDb';

export async function authorizeWallet(credentials: { address: string; nonce: string; signature: string } | undefined) {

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
        let signature: Uint8Array;
        try {
          signature = bs58.decode(credentials.signature);
          if (signature.length !== nacl.sign.signatureLength) return null;
        } catch {
          return null;
        }
        const message = await consumeWalletNonce(credentials.address, credentials.nonce);
        if (!message) return null;
        if (
          !nacl.sign.detached.verify(
            new TextEncoder().encode(message),
            signature,
            publicKey.toBytes()
          )
        ) {
          return null;
        }
        const user = await upsertAuthUser({
          provider: 'solana',
          providerSubject: credentials.address,
          walletAddress: credentials.address,
          displayName: `${credentials.address.slice(0, 4)}...${credentials.address.slice(-4)}`,
        });
        return {
          id: user.id,
          name: user.displayName,
        };
}
