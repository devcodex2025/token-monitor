import DashboardShell from '@/components/DashboardShell';
import PortfolioHistoryModule from '@/components/PortfolioHistoryModule';

export default function PortfolioHistoryPlaceholder({
  params,
}: {
  params: { type: 'stocks' | 'crypto' };
}) {
  const valid = params.type === 'stocks' || params.type === 'crypto';
  if (!valid) {
    return (
      <DashboardShell title="Portfolio History">
        <main className="p-6 text-sm text-[#718096]">Unsupported portfolio type.</main>
      </DashboardShell>
    );
  }
  return (
    <DashboardShell title="Portfolio History">
      <PortfolioHistoryModule type={params.type} />
    </DashboardShell>
  );
}
