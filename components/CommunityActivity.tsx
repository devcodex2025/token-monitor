'use client';

import { useEffect, useState } from 'react';
import { Activity, ChevronDown, Minus, Plus, ShoppingBag, Star } from 'lucide-react';
import type { StockActivity } from '@/lib/stockActivity';
import styles from './CommunityActivity.module.css';

const actions = {
  buy: { icon: Plus, label: 'Added to paper portfolio' },
  sell: { icon: Minus, label: 'Sold from paper portfolio' },
  watch: { icon: Star, label: 'Added to watchlist' },
  checkout: { icon: ShoppingBag, label: 'Portfolio buy on Solana' },
};

function elapsed(now: number, minute: number) {
  const minutes = Math.floor((now - minute) / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return minutes + 'm ago';
  if (minutes < 1440) return Math.floor(minutes / 60) + 'h ago';
  return Math.floor(minutes / 1440) + 'd ago';
}

function ActivityRow({ item, now }: { item: StockActivity; now: number }) {
  const [open, setOpen] = useState(false);
  const { icon: Icon, label } = actions[item.action];
  return <li className={styles.row} data-action={item.action}>
    <span className={styles.icon}><Icon size={16} aria-hidden /></span>
    <span>{label}</span>
    <div className={styles.symbols}>
      {item.symbols.slice(0, open ? undefined : 4).map(symbol => <b key={symbol}>{symbol}</b>)}
      {item.symbols.length > 4 && <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Show less' : '+' + (item.symbols.length - 4) + ' more'}
      </button>}
    </div>
    <time dateTime={new Date(item.minute).toISOString()}>{elapsed(now, item.minute)}</time>
  </li>;
}

export default function CommunityActivity() {
  const [items, setItems] = useState<StockActivity[]>();
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [now, setNow] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let loading = false;
    async function refresh() {
      if (document.hidden || loading) return;
      loading = true;
      clearTimeout(timer);
      try {
        const response = await fetch('/api/stock-activity', { signal: controller.signal, credentials: 'omit' });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!controller.signal.aborted) {
          setItems(data.items);
          setFailed(false);
        }
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        loading = false;
        if (!controller.signal.aborted) {
          setNow(Date.now());
          timer = setTimeout(refresh, 60_000);
        }
      }
    }
    void refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  return <section className={styles.feed} aria-labelledby="community-heading">
    <div className={styles.heading}>
      <Activity size={19} aria-hidden />
      <h2 id="community-heading">Community activity</h2>
      {items && !failed && <small>Updates every minute</small>}
      {items && items.length > 3 && <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? 'Show less' : 'Show more'} <ChevronDown size={15} aria-hidden />
      </button>}
    </div>
    {failed && <p role="status">{items?.length ? 'Updates paused. Showing the last available activity.' : 'Activity unavailable. Retrying shortly.'}</p>}
    {items?.length ? <ol>
      {items.slice(0, expanded ? undefined : 3).map(item =>
        <ActivityRow key={item.minute + item.action} item={item} now={now} />)}
    </ol> : !failed && <p role="status">{items
      ? <>No recent stock activity to show. <a href="/portfolios/stocks">Build a paper portfolio</a></>
      : 'Loading stock activity…'}</p>}
  </section>;
}
