'use client';

import { useEffect, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Clock3, RefreshCw } from 'lucide-react';
import styles from './launchpads.module.css';

const interval = 60_000;
const stamp = (time: number) => new Date(time).toISOString().slice(11, 19) + ' UTC';

export function SampleRefresh({ fetchedAt, checkedAt }: { fetchedAt: number | null; checkedAt: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const refresh = () => startTransition(() => router.refresh());
  const delayed = fetchedAt !== null && checkedAt - fetchedAt >= interval;

  useEffect(() => {
    if (pending) return;
    const due = Date.now() + interval;
    const check = () => {
      if (!document.hidden && Date.now() >= due) startTransition(() => router.refresh());
    };
    const timer = setTimeout(check, interval);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [router, pending, checkedAt]);

  return <div className={styles.refresh}>
    <div role="status" aria-live="polite">
      <Clock3 size={15} aria-hidden="true" />
      {fetchedAt ? <span data-delayed={delayed}> {delayed ? 'Delayed data' : 'Data from'} {stamp(fetchedAt)}</span> : 'Data unavailable'}
      <span>Checked {stamp(checkedAt)}</span>
    </div>
    <span>Auto · 60s</span>
    <button type="button" disabled={pending} onClick={refresh}>
      <RefreshCw size={15} aria-hidden="true" />{pending ? 'Refreshing…' : 'Refresh'}
    </button>
  </div>;
}
