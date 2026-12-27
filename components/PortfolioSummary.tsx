'use client';

import { PieChart } from '@/components/bklit/charts/pie-chart';
import { PieSlice } from '@/components/bklit/charts/pie-slice';
import PortfolioAssetLogo, { usePortfolioImages } from '@/components/PortfolioAssetLogo';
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
  portfolioType: 'stocks' | 'crypto';
}

export default function PortfolioSummary({ cashBalanceCents, positions, snapshots, portfolioType }: Props) {
  const images = usePortfolioImages(portfolioType, positions.map(position => position.assetMint));
  const latest = snapshots[0];
  const previous = snapshots[1];
  const cashCents = Number(latest?.cashBalanceCents ?? cashBalanceCents);
  const positionsValueCents = latest ? Number(latest.positionsValueCents) : positions.length === 0 ? 0 : null;
  const total = positionsValueCents === null ? null : cashCents + positionsValueCents;
  const slices = total === null ? [] : [
    { label: 'Cash', value: cashCents },
    { label: 'Positions', value: positionsValueCents ?? 0 },
  ].filter((s) => s.value > 0);
  const totalSlices = slices.reduce((sum, s) => sum + s.value, 0) || 1;

  const latestValue = latest ? Number(latest.portfolioValueCents) : null;
  const previousValue = previous ? Number(previous.portfolioValueCents) : null;
  const changeCents = previousValue != null && latestValue != null ? latestValue - previousValue : null;
  const changePct = changeCents != null && previousValue != null && previousValue > 0 ? (changeCents! / previousValue) * 100 : null;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4">
        <div className="mx-auto w-fit" aria-hidden="true">
          <PieChart data={slices.map((slice, index) => ({ ...slice, color: colors[index] }))} size={92} innerRadius={34} padAngle={0.035} cornerRadius={3}>
            {slices.map((_, index) => <PieSlice key={index} index={index} />)}
          </PieChart>
        </div>
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-semibold text-white tabular-nums">{total === null ? 'N/A' : cash.format(total / 100)}</p>
          {changeCents != null && (
            <p className={`text-xs tabular-nums ${changeCents >= 0 ? 'text-terminal-link' : 'text-red-400'}`}>
              {changeCents >= 0 ? '+' : ''}{cash.format(changeCents / 100)} {changePct != null && ` (${changePct.toFixed(1)}%)`}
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
              <PortfolioAssetLogo type={portfolioType} mint={position.assetMint} symbol={position.assetSymbol} size={20} images={images} />
              <span className="text-xs font-medium text-terminal-secondary">{position.assetSymbol}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
