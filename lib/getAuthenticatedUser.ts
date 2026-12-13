import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getAuthUserById } from '@/lib/authDb';
import type { AuthUser } from '@/lib/authDb';

export async function getAuthenticatedUser(): Promise<AuthUser | null> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return null;
  return await getAuthUserById(session.user.id);
}
