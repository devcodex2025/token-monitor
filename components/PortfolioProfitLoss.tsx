'use client';

import { useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { curveLinear } from 'd3-shape';
import { Line, LineChart } from '@/components/bklit-pnl/charts/line-chart';
import { ProfitLossLine } from '@/components/bklit-pnl/charts/profit-loss-line';
import { Grid } from '@/components/bklit-pnl/charts/grid';
import { XAxis } from '@/components/bklit-pnl/charts/x-axis';
import { ChartTooltip } from '@/components/bklit-pnl/charts/tooltip';

interface Snapshot {
  portfolioValueCents: string;
  observedAt: number;
}

const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', signDisplay: 'always' });
const ranges = [{ label: '24h', hours: 24 }, { label: '7d', hours: 168 }, { label: 'All', hours: null }] as const;
const theme = {
  '--chart-positive': '#6ee7b7',
  '--chart-negative': '#f87171',
  '--foreground': 'rgb(var(--tm-text))',
  '--muted-foreground': 'rgb(var(--tm-secondary))',
  '--background': 'rgb(var(--tm-panel))',
} as CSSProperties;

export default function PortfolioProfitLoss({ snapshots, initialCapitalCents }: {
  snapshots: Snapshot[];
  initialCapitalCents: string;
}) {
  const [hours, setHours] = useState<number | null>(null);
  const points = useMemo(() => {
    const capital = BigInt(initialCapitalCents);
    const unique = new Map<number, { date: Date; pnl: number }>();
    for (const snapshot of snapshots) {
      if (!Number.isSafeInteger(snapshot.observedAt) || snapshot.observedAt <= 0) continue;
      const difference = Number(BigInt(snapshot.portfolioValueCents) - capital);
      if (!Number.isSafeInteger(difference)) continue;
      unique.set(snapshot.observedAt, { date: new Date(snapshot.observedAt), pnl: difference / 100 });
    }
    return [...unique.values()].sort((a, b) => a.date.getTime() - b.date.getTime());
  }, [initialCapitalCents, snapshots]);
  const latest = points.at(-1);
  const data = useMemo(() => {
    if (hours === null || !latest) return points;
    const cutoff = latest.date.getTime() - hours * 60 * 60 * 1000;
    return points.filter(point => point.date.getTime() >= cutoff);
  }, [hours, latest, points]);

  return (
    <section aria-label="Demo portfolio profit and loss" className="min-w-0 border-t border-terminal-border pt-4" style={theme}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-white">Profit / loss</h3>
          <p className={`mt-1 font-mono text-lg font-semibold ${latest && latest.pnl < 0 ? 'text-red-400' : 'text-terminal-link'}`}>
            {latest ? dollars.format(latest.pnl) : 'N/A'}
          </p>
        </div>
        <div role="group" aria-label="Profit and loss period" className="flex rounded-md border border-terminal-border p-0.5">
          {ranges.map(range => <button key={range.label} type="button" aria-pressed={hours === range.hours} onClick={() => setHours(range.hours)} className="rounded px-2 py-1 text-xs text-terminal-secondary hover:bg-terminal-tint aria-pressed:bg-terminal-tint aria-pressed:text-terminal-link">{range.label}</button>)}
        </div>
      </div>
      {data.length >= 2 ? (
        <div className="mt-2 min-w-0">
          <LineChart data={data} aspectRatio="" style={{ height: 192 }} margin={{ top: 18, right: 16, bottom: 28, left: 16 }} animationDuration={400} accessibility={{ label: 'Demo portfolio profit and loss in USD', names: { pnl: 'Profit / loss' }, table: 'toggle' }}>
            <Grid horizontal highlightRowValues={[0]} highlightRowStroke="#94a3b8" />
            <Line dataKey="pnl" curve={curveLinear} stroke="transparent" strokeWidth={0} showHighlight={false} />
            <ProfitLossLine dataKey="pnl" positiveColor="#6ee7b7" negativeColor="#f87171" />
            <XAxis />
            <ChartTooltip showDatePill={false} content={({ point }) => (
              <div className="rounded-md border border-terminal-border bg-terminal-panel px-3 py-2 text-xs text-terminal-secondary">
                <p>{(point.date as Date).toLocaleString()}</p>
                <p className="mt-1 font-mono font-semibold text-white">{dollars.format(Number(point.pnl))}</p>
              </div>
            )} />
          </LineChart>
        </div>
      ) : <p role="status" className="py-6 text-sm text-terminal-muted">At least two saved valuations are needed for this period.</p>}
      <p className="mt-2 text-[11px] text-terminal-muted">Saved valuation minus initial virtual capital. {latest && `Last valuation ${latest.date.toLocaleString()}.`}</p>
    </section>
  );
}
