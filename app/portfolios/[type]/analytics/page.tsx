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
        <main className="p-6 text-sm text-[#718096]">Unsupported portfolio type.</main>
      </DashboardShell>
    );
  }
  return (
    <DashboardShell title="Portfolio Analytics">
      <PortfolioAnalyticsModule type={params.type} />
    </DashboardShell>
  );
}
