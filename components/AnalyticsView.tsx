import { type ReactNode, Suspense } from 'react';
import { ShimmeringText } from './bklit/shimmering-text';
import { FadeContent } from './react-bits/Effects';
import DashboardShell from '@/components/DashboardShell';

export function AnalyticsView({ title, section = 'Solana analytics', description, controls, children }: {
  title: string;
  section?: string;
  description: string;
  controls?: ReactNode;
  children: ReactNode;
}) {
  return (
    <DashboardShell title={title}>
      <main className="mx-auto w-full max-w-[1440px] space-y-5 p-4 md:p-7">
        <header className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-[.16em] text-terminal-accent">{section}</p>
          <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
          <p className="max-w-3xl text-sm leading-6 text-terminal-secondary">{description}</p>
        </header>
        {controls}
        <Suspense fallback={<p className="terminal-panel p-5 text-sm" role="status"><ShimmeringText text="Loading observations…" /></p>}>
          {children}
        </Suspense>
      </main>
    </DashboardShell>
  );
}

export function Metrics({ items }: { items: [string, ReactNode][] }) {
  return (
    <FadeContent>
      <dl className="tm-metrics grid grid-cols-2 lg:grid-cols-4">
        {items.map(([label, value]) => (
          <div key={label} className="min-w-0 bg-terminal-panel p-4">
            <dt className="text-xs text-terminal-muted">{label}</dt>
            <dd className="mt-2 break-words tabular-nums font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
    </FadeContent>
  );
}

export function DataIssue({ children }: { children: ReactNode }) {
  return <div role="alert" className="terminal-panel p-4 text-sm leading-6 text-terminal-secondary">{children}</div>;
}

export const utc = (ms: number) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

export function percent(value: number | null) {
  return value !== null && Number.isFinite(value)
    ? (value > 0 ? '+' : '') + value.toFixed(2) + '%' : 'N/A';
}
