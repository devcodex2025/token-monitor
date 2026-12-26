import { cache } from 'react';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import DashboardShell from '@/components/DashboardShell';
import { SignalCard } from '@/components/SignalReport';
import { absolute } from '@/lib/search';
import { readSignals } from '@/lib/signalHistory';
import { reportParams, usd, utc } from '@/lib/signalReport';

export const dynamic = 'force-dynamic';
type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ at?: string }> };

const load = cache(async (id: string, at?: string) => {
  const args = reportParams(id, at);
  if (!args) notFound();
  const rows = await readSignals(args.asOf, 'all', args.id).catch(() => null);
  if (!rows) return null;
  if (!rows[0]) notFound();
  return { row: rows[0], asOf: args.asOf };
});

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ id }, { at }] = await Promise.all([params, searchParams]);
  const data = await load(id, at);
  if (!data) return { title: 'Signal history unavailable' };
  const { row, asOf } = data;
  const title = row.symbol + ' · ' + row.stage + ' signal · Token Monitor';
  const description = row.mint + ' · ' + usd(row.price_usd) + ' at ' + utc(row.observed_at);
  const images = [absolute(`/api/reports/${row.id}/card?at=${asOf}`)];
  return { title, description, openGraph: { title, description, images },
    twitter: { card: 'summary_large_image', title, description, images } };
}

export default async function Page({ params, searchParams }: Props) {
  const [{ id }, { at }] = await Promise.all([params, searchParams]);
  const data = await load(id, at);
  return <DashboardShell title="Signal report">
    <main className="mx-auto max-w-4xl space-y-4 p-4 md:p-6">
      <a className="text-sm text-terminal-link" href="/reports">← Signal history</a>
      <h1 className="text-2xl font-bold">Pool observation</h1>
      {data ? <SignalCard {...data} full /> : <p role="alert">Signal history storage unavailable.</p>}
    </main>
  </DashboardShell>;
}
