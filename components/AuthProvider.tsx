'use client';

import { useEffect } from 'react';
import { SessionProvider, useSession } from 'next-auth/react';
import { usePathname, useRouter } from 'next/navigation';
import { syncGuestFavorites } from '@/lib/guestFavorites';

function ImportFavorites() {
  const { data } = useSession();
  const userId = data?.user?.id;
  const pathname = usePathname();
  const router = useRouter();
  useEffect(() => {
    // Watchlist awaits its own import before displaying the account's items.
    if (!userId || pathname === '/watchlist') return;
    const controller = new AbortController();
    syncGuestFavorites(userId, controller.signal).then(imported => {
      if (imported && !controller.signal.aborted && pathname === '/account') router.refresh();
    }).catch(() => {
      // Keep the local copy. Watchlist retries and displays any sync failure.
    });
    return () => controller.abort();
  }, [userId, pathname, router]);
  return null;
}

export default function AuthProvider({ children }: { children: React.ReactNode }) {
  return <SessionProvider><ImportFavorites />{children}</SessionProvider>;
}
