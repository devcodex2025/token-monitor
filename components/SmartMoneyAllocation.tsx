'use client';

import { PieChart } from '@/components/bklit/charts/pie-chart';
import { PieSlice } from '@/components/bklit/charts/pie-slice';

const colors = ['var(--bright)', '#72a7ef', '#b7a0e6', '#f5c877', '#76bac1', 'rgb(var(--tm-secondary))'];

export default function SmartMoneyAllocation({ slices }: { slices: Array<{ label: string; value: number }> }) {
  const data = slices.map((slice, index) => ({ ...slice, color: colors[index] }));
  const total = data.reduce((sum, slice) => sum + slice.value, 0);
  return (
    <div className="mt-2">
      <div className="mx-auto w-fit" aria-hidden="true">
        <PieChart data={data} size={148} innerRadius={49} padAngle={0.035} cornerRadius={3}>
          {data.map((_, index) => <PieSlice key={index} index={index} />)}
        </PieChart>
      </div>
      <ul className="grid grid-cols-2 gap-x-2 gap-y-1 pb-2" aria-label="Share of priced positions">
        {data.map((slice, index) => (
          <li key={index} className="flex min-w-0 items-center gap-1.5 text-[11px] text-terminal-muted">
            <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: slice.color }} />
            <span className="truncate" title={slice.label}>{slice.label}</span>
            <span className="shrink-0 tabular-nums">{(slice.value / total * 100).toFixed(1)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
