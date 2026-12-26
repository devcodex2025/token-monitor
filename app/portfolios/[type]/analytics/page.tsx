import DashboardShell from '@/components/DashboardShell';
import PortfolioAnalyticsModule from '@/components/PortfolioAnalyticsModule';

export default async function PortfolioAnalyticsPlaceholder({
  params,
}: {
  params: Promise<{ type: string }>;
}) {
  const { type } = await params;
  const valid = type === 'stocks' || type === 'crypto';
  if (!valid) {
    return (
      <DashboardShell title="Portfolio Analytics">
        <main className="p-6 text-sm text-terminal-muted">Unsupported portfolio type.</main>
      </DashboardShell>
    );
  }
  return (
    <DashboardShell title="Portfolio Analytics">
      <PortfolioAnalyticsModule type={type} />
    </DashboardShell>
  );
}
