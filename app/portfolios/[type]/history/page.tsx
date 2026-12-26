import DashboardShell from '@/components/DashboardShell';
import PortfolioHistoryModule from '@/components/PortfolioHistoryModule';

export default async function PortfolioHistoryPlaceholder({
  params,
}: {
  params: Promise<{ type: string }>;
}) {
  const { type } = await params;
  const valid = type === 'stocks' || type === 'crypto';
  if (!valid) {
    return (
      <DashboardShell title="Portfolio History">
        <main className="p-6 text-sm text-terminal-muted">Unsupported portfolio type.</main>
      </DashboardShell>
    );
  }
  return (
    <DashboardShell title="Portfolio History">
      <PortfolioHistoryModule type={type} />
    </DashboardShell>
  );
}
