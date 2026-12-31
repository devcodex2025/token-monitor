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

// Examples never enter the API or carry invented transaction times.
type Example = Pick<StockActivity, 'action' | 'symbols'> & { name: string; handle: string };
const examples: Example[] = [
  { name: 'Mira K.', handle: 'mira_loop', action: 'buy', symbols: ['NVDA', 'AAPL', 'MSFT'] },
  { name: 'Leo B.', handle: 'leoatlas', action: 'watch', symbols: ['TSLA', 'AMD'] },
  { name: 'Anya S.', handle: 'anya_orbit', action: 'checkout', symbols: ['GOOGL', 'AMZN', 'META'] },
  { name: 'Max R.', handle: 'max_river', action: 'buy', symbols: ['NFLX', 'DIS'] },
  { name: 'Zoe L.', handle: 'zoefern', action: 'sell', symbols: ['TSLA'] },
  { name: 'Kai T.', handle: 'kai_north', action: 'watch', symbols: ['AVGO', 'NVDA', 'INTC'] },
];

const liveKey = 'tm-stock-activity-live';
const muteKey = 'tm-stock-activity-muted';
const firstDelay = 1600;
const visibleMs = 6000;
const gapMs = 8000;

function elapsed(minute: number) {
  const minutes = Math.floor((Date.now() - minute) / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return minutes + 'm ago';
  if (minutes < 1440) return Math.floor(minutes / 60) + 'h ago';
  return Math.floor(minutes / 1440) + 'd ago';
}

export default function CommunityActivity() {
  const [item, setItem] = useState<Example | StockActivity>();
  const [leaving, setLeaving] = useState(false);
  const [muted, setMuted] = useState(false);
  const toast = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (muted) return;
    let live = false;
    try {
      if (sessionStorage.getItem(muteKey)) return;
      live = !!localStorage.getItem(liveKey);
    } catch { /* Storage can be disabled. Keep the mode in memory. */ }

    const controller = new AbortController();
    const shown = new Set<string>();
    const eventKey = (row: StockActivity) => [row.minute, row.action, ...row.symbols].join(':');
    let queue: StockActivity[] = [];
    let index = 0;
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
      const event = queue.shift();
      if (live && !event) return;
      if (event) shown.add(eventKey(event));
      setLeaving(false);
      setItem(event ?? examples[index++ % examples.length]);
      timer = setTimeout(hide, visibleMs - 300);
    }

    async function refresh() {
      if (document.hidden || refreshing) return;
      clearTimeout(poll);
      refreshing = true;
      try {
        const response = await fetch('/api/stock-activity', { signal: controller.signal, credentials: 'omit' });
        if (!response.ok) return;
        const { items }: { items: StockActivity[] } = await response.json();
        if (controller.signal.aborted) return;
        if (items.length && !live) {
          live = true;
          try { localStorage.setItem(liveKey, '1'); } catch { /* In-memory mode still applies. */ }
        }
        queue = items.filter(row => !shown.has(eventKey(row)));
        if (!timer && queue.length) show();
      } catch { /* A failed refresh never switches a live feed back to examples. */ }
      finally {
        refreshing = false;
        if (!controller.signal.aborted) poll = setTimeout(refresh, 60_000);
      }
    }

    function start() {
      if (document.hidden) return;
      if (!timer && !live) show();
      void refresh();
    }
    // Start with one labelled example on a new browser. Once real activity
    // exists, finish the current toast and use only the server queue.
    const initial = setTimeout(start, firstDelay);
    document.addEventListener('visibilitychange', start);
    return () => {
      controller.abort();
      clearTimeout(initial);
      clearTimeout(timer);
      clearTimeout(poll);
      document.removeEventListener('visibilitychange', start);
    };
  }, [muted]);

  if (muted || !item) return null;
  const { icon: Icon, label } = actions[item.action];
  const mute = 'Hide activity notifications for this session';
  return <div className={styles.toast} ref={toast} data-action={item.action} data-leaving={leaving}>
    <span className={styles.icon}><Icon size={20} strokeWidth={1.8} aria-hidden /></span>
    <div role="status" aria-atomic="true" className={styles.content}>
      {'minute' in item ? (
        <div className={styles.meta}>
          Community activity
          <time dateTime={new Date(item.minute).toISOString()}>{elapsed(item.minute)}</time>
        </div>
      ) : (
        <>
          <div className={styles.meta}>Sample activity</div>
          <div className={styles.person}>{item.name} <span>@{item.handle}</span></div>
        </>
      )}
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
