import SignalHistory from '@/components/SignalReport';
import ObservationReport from '@/components/ObservationReport';
import DashboardShell from '@/components/DashboardShell';

export default function ReportsPage() {
  return (
    <DashboardShell title="Research Reports">
      <main className="min-h-screen p-4 md:p-6">
        <div className="mx-auto max-w-[1500px] space-y-5">
          <header>
            <p className="text-xs uppercase tracking-[0.16em] text-terminal-accent">Public Research</p>
            <h1 className="mt-1 text-2xl font-bold text-white">Reports</h1>
          </header>
          <SignalHistory />
          <ObservationReport />
          <section className="rounded-lg border border-[#503f20] bg-[#18150e] p-6">
            <h2 className="font-semibold text-[#e1bf67]">Published research unavailable</h2>
            <p className="mt-2 text-sm leading-6 text-[#b2a98f]">
              Reports are not published until source coverage, methodology, snapshots,
              sample size, and limitations have been verified. This page avoids invented findings.
            </p>
          </section>
        </div>
      </main>
    </DashboardShell>
  );
}
