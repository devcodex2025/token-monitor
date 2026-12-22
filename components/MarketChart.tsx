'use client';
import { useState } from 'react';

type Props = {
  history: [number, number][];
  symbol: string;
  price: number | null;
  change: number | null;
  stock?: boolean;
};
const usd = (value: number) =>
  value.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: value < 1 ? 6 : 2,
  });
const stamp = (time: number, format: 'time' | 'date' | 'both') =>
  new Date(time).toLocaleString('en-GB', {
    timeZone: 'UTC',
    ...(format === 'time' ? {} : { month: 'short', day: 'numeric' }),
    ...(format === 'date' ? {} : { hour: '2-digit', minute: '2-digit' }),
  });
const day = 86400000;

export default function MarketChart({ history, symbol, price, change, stock }: Props) {
  const [period, setPeriod] = useState(7);
  const [average, setAverage] = useState(7);
  const [cursor, setCursor] = useState<number | null>(null);
  const end = history.at(-1)?.[0] ?? 0;
  const rows = history.filter(([t]) => t >= end - period * day);
  const start = rows[0]?.[0] ?? 0;
  const prices = rows.map((row) => row[1]);
  const index = Math.min(cursor ?? rows.length - 1, rows.length - 1);
  const sma = rows.map((_, i) => {
    const limit = i + 1;
    if (!average || limit < average) return null;
    return rows.slice(limit - average, limit).reduce((sum, row) => sum + row[1], 0) / average;
  });
  const low = Math.min(...prices),
    high = Math.max(...prices);
  const all = prices.concat(sma.filter((v): v is number => v !== null));
  const bottom = Math.min(...all),
    top = Math.max(...all);
  const pad = (top - bottom) * 0.08 || top * 0.005;
  const range = top - bottom + pad * 2;
  const x = (i: number) => ((rows[i][0] - start) / (end - start)) * 100;
  const y = (v: number) => ((top + pad - v) / range) * 100;
  const line = (values: (number | null)[]) =>
    values.map((v, i) => (v === null ? '' : x(i) + ',' + y(v))).join(' ');
  const changePct = (prices.at(-1)! / prices[0] - 1) * 100;
  return (
    <section aria-label={symbol + ' price history'} className="market-chart">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xs font-semibold text-terminal-secondary">
            {symbol} / USD · {stock ? 'Solana stock token' : 'Spot price'}
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <strong className="text-3xl font-semibold tracking-tight">
              {price === null ? '—' : usd(price)}
            </strong>
            {change !== null && (
              <span
                className={
                  'rounded-lg px-2 py-1 text-xs ' +
                  (change < 0 ? 'bg-red-400/10 text-red-300' : 'bg-emerald-400/10 text-emerald-300')
                }
              >
                {change > 0 ? '+' : ''}
                {change.toFixed(2)}% · 24h
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex gap-1" role="group" aria-label="Chart range">
            {[1, 7, 30].map((d) => (
              <button
                key={d}
                aria-pressed={period === d}
                onClick={() => {
                  setPeriod(d);
                  setCursor(null);
                }}
              >
                {d}D
              </button>
            ))}
          </div>
          <select
            aria-label="Simple moving average in samples"
            value={average}
            onChange={(e) => setAverage(Number(e.target.value))}
          >
            <option value={0}>SMA off</option>
            {[7, 24, 30].map((n) => (
              <option key={n} value={n}>
                SMA {n}
              </option>
            ))}
          </select>
        </div>
      </div>
      {rows.length < 2 ? (
        <p className="py-12 text-center text-sm">No price history available for this range.</p>
      ) : (
        <>
          <div className="my-5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-terminal-secondary">
            <span>{stamp(rows[index][0], 'both')} UTC</span>
            <b className="text-terminal-accent">{usd(prices[index])}</b>
            {average > 0 && (
              <span className="text-sky-300">
                SMA {average} · {rows.length < average ? 'insufficient data (need ' + average + ' samples, have ' + rows.length + ')' : (sma[index] === null ? '—' : usd(sma[index]))}
              </span>
            )}
          </div>
          <div
            className="price-plot"
            role="slider"
            aria-label="Inspect historical price"
            tabIndex={0}
            aria-valuemin={0}
            aria-valuemax={rows.length - 1}
            aria-valuenow={index}
            aria-valuetext={stamp(rows[index][0], 'both') + ' UTC ' + usd(prices[index])}
            onKeyDown={(e) => {
              if (!['ArrowLeft', 'ArrowRight', 'Home', 'End', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
              e.preventDefault();
              setCursor(
                e.key === 'Home'
                  ? 0
                  : e.key === 'End'
                    ? null
                    : Math.max(
                        0,
                        Math.min(
                          rows.length - 1,
                          index + (['ArrowLeft', 'ArrowDown'].includes(e.key) ? -1 : 1),
                        ),
                      ),
              );
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === 'mouse') setCursor(null);
            }}
            onPointerMove={inspect}
            onPointerDown={inspect}
          >
            {[0, 25, 50, 75, 100].map((p) => (
              <div key={p} className="chart-grid" style={{ top: p + '%' }}>
                <span>{usd(top + pad - (p * range) / 100)}</span>
              </div>
            ))}
            <svg
              aria-hidden
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="absolute inset-0 h-full w-full"
            >
              <defs>
                <linearGradient id="area" x2="0" y2="1">
                  <stop stopColor="var(--ember)" stopOpacity=".28" />
                  <stop offset="1" stopColor="var(--ember)" stopOpacity="0" />
                </linearGradient>
              </defs>
              <polygon fill="url(#area)" points={'0,100 ' + line(prices) + ' 100,100'} />
              <polyline
                fill="none"
                stroke="var(--ember)"
                strokeWidth="2"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                points={line(prices)}
              />
              {average > 0 && (
                <polyline
                  fill="none"
                  stroke="#7dd3fc"
                  strokeWidth="1.6"
                  vectorEffect="non-scaling-stroke"
                  points={line(sma)}
                />
              )}
            </svg>
            <i className="chart-cross" style={{ left: x(index) + '%' }}>
              <i style={{ top: y(prices[index]) + '%' }} />
            </i>
            <div className="chart-times">
              {[0, 1, 2, 3, 4].map((n) => (
                <span key={n}>{stamp(start + (n * (end - start)) / 4, period === 1 ? 'time' : 'date')}</span>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2 border-t border-terminal-border pt-4 text-xs text-terminal-muted">
            {[
              [period + 'D low', usd(low)],
              [period + 'D high', usd(high)],
              [period + 'D change', (changePct > 0 ? '+' : '') + changePct.toFixed(2) + '%'],
            ].map(([label, value]) => (
              <div key={label}>
                {label}
                <b className="mt-1 block text-sm font-medium text-white sm:text-lg">{value}</b>
              </div>
            ))}
          </div>
        </>
      )}
      <p className="mt-4 text-xs leading-5 text-terminal-muted">
        CoinGecko · USD · UTC · Sampled prices
        {stock ? ' for the tokenized asset on Solana. Underlying exchange prices are excluded.' : '.'}{' '}
        {average > 0 && 'SMA uses the last ' + average + ' price samples in the selected range.'}
      </p>
    </section>
  );
  function inspect(e: React.PointerEvent<HTMLDivElement>) {
    const bounds = e.currentTarget.getBoundingClientRect();
    const target = start + ((end - start) * (e.clientX - bounds.left)) / bounds.width;
    setCursor(
      rows.reduce((best, [t], i) => (Math.abs(t - target) < Math.abs(rows[best][0] - target) ? i : best), 0),
    );
  }
}
