import { session, quarter, type Bar } from './stockSessions';

export function afterHours(bars: Bar[]) {
  const windows: Array<{
    close: number; open: number; first?: number; last?: number;
    change: number | null; expected: number; count: number; volume: number | null;
  }> = [];
  const counts = { Regular: 0, 'Before open': 0, 'After close': 0, Closed: 0, Unknown: 0 };
  const byTime = new Map(bars.map(b => [b.time,b]));
  for (const b of bars) counts[session(b.time - 1).phase]++;
  if (!bars.length) return { windows, counts };
  const last = bars[bars.length - 1].time;
  let close: number | null = null;
  for (let t = bars[0].time; t <= last; t += quarter) {
    const s = session(t);
    if (s.phase === 'Unknown') { close = null; continue; }
    if (s.phase === 'After close' && s.minute === s.close) close = t;
    if (s.phase === 'Regular' && s.minute === 570 && close !== null) {
      const start = byTime.get(close);
      const end = byTime.get(t);
      const observed = bars.filter(b => b.time > close! && b.time <= t);
      windows.push({
        close, open: t, first: start?.price, last: end?.price,
        change: start && end ? (end.price / start.price - 1) * 100 : null,
        expected: (t-close)/quarter, count: observed.length,
        volume: observed.length ? observed.reduce((sum,b) => sum + b.volume,0) : null,
      });
      close = null;
    }
  }
  return { windows, counts };
}
