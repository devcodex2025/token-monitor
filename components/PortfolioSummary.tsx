'use client';

import { PieChart } from '@/components/bklit/charts/pie-chart';
import { PieSlice } from '@/components/bklit/charts/pie-slice';
import AssetLogo from '@/components/AssetLogo';
import type { PortfolioPosition } from '@/lib/portfolioDb';

const colors = ['var(--bright)', '#72a7ef', '#b7a0e6', '#f5c877', '#76bac1', 'rgb(var(--tm-secondary))'];
const cash = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

interface Snapshot {
  portfolioValueCents: string;
  cashBalanceCents: string;
  positionsValueCents: string;
  observedAt: number;
}

interface Props {
  cashBalanceCents: string;
  positions: PortfolioPosition[];
  snapshots: Snapshot[];
}

export default function PortfolioSummary({ cashBalanceCents, positions, snapshots }: Props) {
  const latest = snapshots[0];
  const previous = snapshots[1];
  const cashCents = Number(latest?.cashBalanceCents ?? cashBalanceCents);
  const positionsValueCents = Number(latest?.positionsValueCents ?? '0');
  const total = cashCents + positionsValueCents;
  const slices = [
    { label: 'Cash', value: cashCents },
    { label: 'Positions', value: positionsValueCents },
  ].filter((s) => s.value > 0);
  const totalSlices = slices.reduce((sum, s) => sum + s.value, 0) || 1;

  const latestValue = Number(latest?.portfolioValueCents ?? cashCents);
  const previousValue = previous ? Number(previous.portfolioValueCents) : null;
  const changeCents = previousValue != null ? latestValue - previousValue : null;
  const changePct = previousValue != null && previousValue > 0 ? (changeCents! / previousValue) * 100 : null;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4">
        <div className="mx-auto w-fit" aria-hidden="true">
          <PieChart data={slices.map((slice, index) => ({ ...slice, color: colors[index] }))} size={92} innerRadius={34} padAngle={0.035} cornerRadius={3}>
            {slices.map((_, index) => <PieSlice key={index} index={index} />)}
          </PieChart>
        </div>
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-semibold text-white tabular-nums">{cash.format(total / 100)}</p>
          {changeCents != null && (
            <p className={`text-xs tabular-nums ${changeCents >= 0 ? 'text-terminal-link' : 'text-red-400'}`}>
              {changeCents >= 0 ? '+' : ''}{cash.format(changeCents / 100)} ({changePct?.toFixed(1)}%)
            </p>
          )}
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-terminal-muted">
            {slices.map((slice, index) => (
              <span key={index} className="flex items-center gap-1.5">
                <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: colors[index] }} />
                {slice.label} {(slice.value / totalSlices * 100).toFixed(1)}%
              </span>
            ))}
          </div>
        </div>
      </div>
      {positions.length > 0 && (
        <ul className="flex flex-wrap items-center gap-2" aria-label="Held positions">
          {positions.slice(0, 8).map((position) => (
            <li key={position.id} className="flex items-center gap-1.5 rounded-md border border-terminal-border bg-terminal-side px-2 py-1" title={position.assetName}>
              <AssetLogo src={null} symbol={position.assetSymbol} size={20} fallback={`/api/stocks/logo/${encodeURIComponent(position.assetSymbol)}`} />
              <span className="text-xs font-medium text-terminal-secondary">{position.assetSymbol}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
