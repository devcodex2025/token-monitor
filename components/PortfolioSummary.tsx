'use client';

import Link from 'next/link';
import { useState } from 'react';
import { PieChart } from '@/components/bklit/charts/pie-chart';
import { PieSlice } from '@/components/bklit/charts/pie-slice';
import PortfolioAssetLogo, { usePortfolioImages } from '@/components/PortfolioAssetLogo';
import type { PortfolioPosition } from '@/lib/portfolioDb';
import PortfolioProfitLoss from '@/components/PortfolioProfitLoss';

const colors = ['var(--bright)', '#72a7ef', '#b7a0e6', '#f5c877', '#76bac1', 'rgb(var(--tm-secondary))'];
const cash = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

interface Snapshot {
  portfolioValueCents: string;
  cashBalanceCents: string;
  positionsValueCents: string;
  observedAt: number;
}

interface Props {
  initialCapitalCents: string;
  cashBalanceCents: string;
  positions: PortfolioPosition[];
  snapshots: Snapshot[];
  portfolioType: 'stocks' | 'crypto';
}

export default function PortfolioSummary({ initialCapitalCents, cashBalanceCents, positions, snapshots, portfolioType }: Props) {
  const [allocationMode, setAllocationMode] = useState<'holdings' | 'balance'>(positions.length ? 'holdings' : 'balance');
  const [activeSlice, setActiveSlice] = useState<number | null>(null);
  const [showAll, setShowAll] = useState(false);
  const images = usePortfolioImages(portfolioType, positions.map(position => position.assetMint));
  const latest = snapshots[0];
  const previous = snapshots[1];
  const cashCents = Number(latest?.cashBalanceCents ?? cashBalanceCents);
  const positionsValueCents = latest ? Number(latest.positionsValueCents) : positions.length === 0 ? 0 : null;
  const total = positionsValueCents === null ? null : cashCents + positionsValueCents;
  const balanceSlices = total === null ? [] : [
    { label: 'Cash', value: cashCents },
    { label: 'Positions', value: positionsValueCents ?? 0 },
  ].filter((s) => s.value > 0);
  const holdingSlices = positions.map(position => ({
    label: position.assetSymbol,
    value: Number(position.costBasisCents),
  })).filter(slice => Number.isSafeInteger(slice.value) && slice.value > 0);
  const slices = allocationMode === 'holdings' ? holdingSlices : balanceSlices;
  const displayedTotal = allocationMode === 'holdings'
    ? holdingSlices.reduce((sum, slice) => sum + slice.value, 0)
    : total;
  const totalSlices = slices.reduce((sum, s) => sum + s.value, 0) || 1;
  const selected = activeSlice === null ? null : slices[activeSlice];

  const latestValue = latest ? Number(latest.portfolioValueCents) : null;
  const previousValue = previous ? Number(previous.portfolioValueCents) : null;
  const changeCents = previousValue != null && latestValue != null ? latestValue - previousValue : null;
  const changePct = changeCents != null && previousValue != null && previousValue > 0 ? (changeCents! / previousValue) * 100 : null;

  return (
    <div className="min-w-0 space-y-3">
      <div role="group" aria-label="Allocation view" className="flex flex-wrap gap-1 rounded-md border border-terminal-border p-1">
        {(['holdings', 'balance'] as const).map(mode => (
          <button key={mode} type="button" aria-pressed={allocationMode === mode} onClick={() => { setAllocationMode(mode); setActiveSlice(null); }} className="rounded px-3 py-1.5 text-xs text-terminal-secondary hover:bg-terminal-tint aria-pressed:bg-terminal-tint aria-pressed:text-terminal-link">
            {mode === 'holdings' ? 'Holdings allocation' : 'Cash & positions'}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <div className="w-fit shrink-0" aria-hidden="true">
          <PieChart data={slices.map((slice, index) => ({ ...slice, color: colors[index % colors.length] }))} size={144} innerRadius={38} padAngle={0.012} cornerRadius={3} hoveredIndex={activeSlice} onHoverChange={setActiveSlice}>
            {slices.map((_, index) => <PieSlice key={index} index={index} animate={false} hoverEffect="grow" />)}
          </PieChart>
        </div>
        <div className="min-w-0 space-y-1">
          <p className="text-[11px] text-terminal-secondary">{selected?.label ?? (allocationMode === 'holdings' ? 'Invested in holdings' : 'Portfolio value')}</p>
          <p className="text-sm font-semibold text-white tabular-nums" aria-live="polite">{displayedTotal === null ? 'N/A' : cash.format((selected?.value ?? displayedTotal) / 100)}</p>
          {changeCents != null && (
            <p className={`text-xs tabular-nums ${changeCents >= 0 ? 'text-terminal-link' : 'text-red-400'}`}>
              {changeCents >= 0 ? '+' : ''}{cash.format(changeCents / 100)} {changePct != null && ` (${changePct.toFixed(1)}%)`}
            </p>
          )}
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-terminal-muted">
            {slices.map((slice, index) => (
              <button type="button" key={slice.label} aria-pressed={activeSlice === index} onMouseEnter={() => setActiveSlice(index)} onMouseLeave={() => setActiveSlice(null)} onFocus={() => setActiveSlice(index)} onBlur={() => setActiveSlice(null)} onClick={() => setActiveSlice(activeSlice === index ? null : index)} className="flex items-center gap-1.5 rounded border border-terminal-border px-2 py-1.5 text-terminal-secondary transition-colors hover:bg-terminal-tint aria-pressed:bg-terminal-tint">
                <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: colors[index % colors.length] }} />
                {slice.label} {(slice.value / totalSlices * 100).toFixed(1)}%
              </button>
            ))}
          </div>
        </div>
      </div>
      {allocationMode === 'holdings' && <p className="text-[11px] text-terminal-muted">Shares of invested capital at cost basis. Virtual cash is excluded.</p>}
      {allocationMode === 'holdings' && holdingSlices.length === 0 && <p role="status" className="text-sm text-terminal-secondary">No invested holdings yet.</p>}
      {positions.length > 0 && (
        <ul className="flex flex-wrap items-center gap-2" aria-label="Held positions">
          {(showAll ? positions : positions.slice(0, 8)).map((position) => (
            <li key={position.id} title={position.assetName}>
              <Link href={portfolioType === 'stocks' ? `/stocks/${encodeURIComponent(position.assetMint)}` : `/tokens/${encodeURIComponent(position.assetMint)}`} className="flex items-center gap-2 rounded-md border border-terminal-border bg-terminal-side px-2 py-1.5 transition-colors hover:border-terminal-outline hover:bg-terminal-tint">
              <PortfolioAssetLogo type={portfolioType} mint={position.assetMint} symbol={position.assetSymbol} size={28} images={images} />
              <span className="text-xs font-medium text-terminal-secondary">{position.assetSymbol}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {positions.length > 8 && <button type="button" aria-expanded={showAll} onClick={() => setShowAll(!showAll)} className="rounded px-2 py-1 text-xs font-semibold text-terminal-link hover:bg-terminal-tint">{showAll ? 'Show fewer assets' : `Show all ${positions.length} assets`}</button>}
      <PortfolioProfitLoss snapshots={snapshots} initialCapitalCents={initialCapitalCents} />
    </div>
  );
}
