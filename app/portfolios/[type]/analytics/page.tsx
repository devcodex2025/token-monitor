import DashboardShell from '@/components/DashboardShell';
import PortfolioAnalyticsModule from '@/components/PortfolioAnalyticsModule';

export default function PortfolioAnalyticsPlaceholder({
  params,
}: {
  params: { type: 'stocks' | 'crypto' };
}) {
  const valid = params.type === 'stocks' || params.type === 'crypto';
  if (!valid) {
    return (
      <DashboardShell title="Portfolio Analytics">
        <main className="p-6 text-sm text-terminal-muted">Unsupported portfolio type.</main>
      </DashboardShell>
    );
  }
  return (
    <DashboardShell title="Portfolio Analytics">
      <PortfolioAnalyticsModule type={params.type} />
    </DashboardShell>
  );
}
