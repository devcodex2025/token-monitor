'use client';

import { useEffect, useRef, useState } from 'react';
import { BriefcaseBusiness, CircleMinus, ShoppingBag, Star, X } from 'lucide-react';
import type { StockActivity } from '@/lib/stockActivity';
import styles from './CommunityActivity.module.css';

const actions = {
  buy: { icon: BriefcaseBusiness, label: 'Added to paper portfolio' },
  sell: { icon: CircleMinus, label: 'Sold from paper portfolio' },
  watch: { icon: Star, label: 'Added to watchlist' },
  checkout: { icon: ShoppingBag, label: 'Portfolio buy on Solana' },
};

const muteKey = 'tm-stock-activity-muted';
const seenKey = 'tm-stock-activity-seen';
const recentMs = 5 * 60_000;
const firstDelay = 1600;
const visibleMs = 6000;
const gapMs = 8000;

function elapsed(minute: number) {
  const minutes = Math.floor((Date.now() - minute) / 60000);
  return minutes < 1 ? 'Just now' : minutes + 'm ago';
}

export default function CommunityActivity() {
  const [item, setItem] = useState<StockActivity>();
  const [leaving, setLeaving] = useState(false);
  const [muted, setMuted] = useState(false);
  const toast = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (muted) return;
    // The API groups activity by minute and action. Remember those groups
    // across reloads without persisting any portfolio details.
    let shown: string[] = [];
    try {
      if (sessionStorage.getItem(muteKey)) return;
      shown = sessionStorage.getItem(seenKey)?.split(',') ?? [];
    } catch { /* Storage can be disabled. Keep deduplication in memory. */ }

    const controller = new AbortController();
    const eventKey = (row: StockActivity) => row.minute + ':' + row.action;
    let queue: StockActivity[] = [];
    let refreshing = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let poll: ReturnType<typeof setTimeout>;

    function hide() {
      if (toast.current?.matches(':hover, :focus-within')) {
        timer = setTimeout(hide, 500);
        return;
      }
      setLeaving(true);
      timer = setTimeout(() => {
        setItem(undefined);
        timer = setTimeout(show, gapMs);
      }, 300);
    }

    function show() {
      timer = undefined;
      if (document.hidden) return;
      const now = Date.now();
      const event = queue.find(row => row.minute <= now && now - row.minute < recentMs &&
        !shown.includes(eventKey(row)));
      if (!event) return;
      shown = [...shown, eventKey(event)].slice(-24);
      try { sessionStorage.setItem(seenKey, shown.join(',')); } catch { /* In-memory only. */ }
      setLeaving(false);
      setItem(event);
      timer = setTimeout(hide, visibleMs - 300);
    }

    async function refresh() {
      if (document.hidden || refreshing) return;
      clearTimeout(poll);
      refreshing = true;
      try {
        const response = await fetch('/api/stock-activity', { signal: controller.signal, credentials: 'omit' });
        if (!response.ok) {
          queue = [];
          return;
        }
        const { items }: { items: StockActivity[] } = await response.json();
        if (controller.signal.aborted) return;
        queue = items.filter(row => Object.hasOwn(actions, row.action) && row.symbols.length > 0);
        if (!timer && queue.length) show();
      } catch {
        queue = [];
      } finally {
        refreshing = false;
        if (!controller.signal.aborted) poll = setTimeout(refresh, 60_000);
      }
    }

    const initial = setTimeout(refresh, firstDelay);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      controller.abort();
      clearTimeout(initial);
      clearTimeout(timer);
      clearTimeout(poll);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [muted]);

  if (muted || !item) return null;
  const { icon: Icon, label } = actions[item.action];
  const mute = 'Hide activity notifications for this session';
  return <div className={styles.toast} ref={toast} data-action={item.action} data-leaving={leaving}>
    <span className={styles.icon}><Icon size={20} strokeWidth={1.8} aria-hidden /></span>
    <div role="status" aria-atomic="true" className={styles.content}>
      <div className={styles.meta}>
        Community activity
        <time dateTime={new Date(item.minute).toISOString()}>{elapsed(item.minute)}</time>
      </div>
      <strong>{label}</strong>
      <div className={styles.symbols}>
        {item.symbols.slice(0, 3).map(symbol => <b key={symbol}>{symbol}</b>)}
        {item.symbols.length > 3 && <span title={item.symbols.slice(3).join(', ')}>+{item.symbols.length - 3}</span>}
      </div>
    </div>
    <button type="button" aria-label={mute} title={mute} onClick={() => {
      setMuted(true);
      try { sessionStorage.setItem(muteKey, '1'); } catch { /* Muted until unmount. */ }
    }}><X size={16} aria-hidden /></button>
  </div>;
}
