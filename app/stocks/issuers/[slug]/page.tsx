import DashboardShell from '@/components/DashboardShell';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  robots: { index: false, follow: true },
};


export default async function IssuerDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <DashboardShell title="Issuer">
      <main className="min-h-screen p-4 md:p-6">
        <div className="mx-auto max-w-[1500px]">
          <section className="rounded-lg border border-[#503f20] bg-[#18150e] p-6">
            <h1 className="text-xl font-bold text-white">Issuer detail unavailable</h1>
            <p className="mt-2 text-sm text-[#b2a98f]">
              The identifier <span className="font-mono">{slug}</span> is not backed by a
              separately verified issuer-detail snapshot yet. No issuer description,
              custody or redemption details are fabricated.
            </p>
          </section>
        </div>
      </main>
    </DashboardShell>
  );
}
