import type { CgOhlcvTuple } from '@/types/coingecko';

// NYSE scheduled core session, including early closes. No inference beyond the published years.
// https://ir.theice.com/press/news-details/2025/NYSE-Group-Announces-2026-2027-and-2028-Holiday-and-Early-Closings-Calendar/default.aspx
const holidays = new Set([
  '2026-01-01','2026-01-19','2026-02-16','2026-04-03','2026-05-25','2026-06-19','2026-07-03','2026-09-07','2026-11-26','2026-12-25',
  '2027-01-01','2027-01-18','2027-02-15','2027-03-26','2027-05-31','2027-06-18','2027-07-05','2027-09-06','2027-11-25','2027-12-24',
  '2028-01-17','2028-02-21','2028-04-14','2028-05-29','2028-06-19','2028-07-04','2028-09-04','2028-11-23','2028-12-25',
]);
const early = new Set(['2026-11-27','2026-12-24','2027-11-26','2028-07-03','2028-11-24']);
const eastern = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York',
  year: 'numeric', month: '2-digit', day: '2-digit', hourCycle: 'h23', hour: '2-digit', minute: '2-digit', weekday: 'short' });

export function session(time: number) {
  const parts = Object.fromEntries(eastern.formatToParts(time).map(p => [p.type, p.value]));
  const date = [parts.year,parts.month,parts.day].join('-');
  const minute = Number(parts.hour) * 60 + Number(parts.minute);
  const close = early.has(date) ? 780 : 960;
  const phase = +parts.year < 2026 || +parts.year > 2028 ? 'Unknown' :
    ['Sat','Sun'].includes(parts.weekday) || holidays.has(date) ? 'Closed' :
    minute < 570 ? 'Before open' : minute < close ? 'Regular' : 'After close';
  return { date, minute, close, phase } as const;
}

export const quarter = 900000;
export type Bar = { time: number; price: number; volume: number };
export function closedBars(candles: CgOhlcvTuple[], now: number) {
  const byTime = new Map<number, Bar | null>();
  for (const row of candles) {
    if (!Array.isArray(row) || row.length !== 6 || !row.every(Number.isFinite)) continue;
    const [t, open, high, low, price, volume] = row;
    const time = t * 1000 + quarter;
    if (time % quarter || time > now || time <= now - 7 * 86400000 || volume <= 0 ||
        low <= 0 || low > Math.min(price,open) || high < Math.max(price,open)) continue;
    byTime.set(time, byTime.has(time) ? null : { time, price, volume });
  }
  return [...byTime.values()].filter((b): b is Bar => b !== null).sort((a,b) => a.time-b.time);
}

export function referencePairs(bars: Bar[], ticker: string, input: string) {
  const quotes = new Map<number, number>();
  const lines = input.trim().split(/\r?\n/);
  if (lines.length > 5000) throw new Error('Use up to 5,000 rows.');
  for (const [i, line] of lines.entries()) {
    if (!line.trim() || (!i && line.trim() === 'ticker,utc,usd')) continue;
    const fields = line.split(',').map(s => s.trim());
    const [symbol, stamp, raw] = fields;
    const time = Date.parse(stamp);
    const usd = Number(raw);
    if (fields.length !== 3 || symbol.toUpperCase() !== ticker || !Number.isFinite(time) ||
        new Date(time).toISOString().replace('.000Z','Z') !== stamp || !/^\d+(\.\d+)?$/.test(raw) ||
        !Number.isFinite(usd) || usd <= 0 || quotes.has(time)) {
      throw new Error('Check row ' + (i + 1) + '. Use the selected ticker, a unique UTC close and a positive USD price.');
    }
    quotes.set(time,usd);
  }
  const pairs = bars.flatMap(bar => {
    const reference = quotes.get(bar.time);
    if (!reference || session(bar.time - 1).phase !== 'Regular') return [];
    const gap = (bar.price / reference - 1) * 100;
    return Number.isFinite(gap) ? [{ ...bar, reference, gap }] : [];
  });
  return { pairs, rejected: quotes.size - pairs.length };
}
export type Pair = ReturnType<typeof referencePairs>['pairs'][number];
