import { notFound } from 'next/navigation';
import DashboardShell from '@/components/DashboardShell';
import SearchGraph from '@/components/SearchGraph';
import { pages, pageMetadata } from '@/lib/search';
import { guides, slugs, type Slug } from '../content';
import {
  DEFAULT_MIN_LIQUIDITY_USD,
  DEFAULT_MAX_LIQUIDITY_USD,
  MAX_WASH_TRADING_VOL_RESERVE_RATIO,
  MIN_BUY_SELL_RATIO_1H,
  MIN_BUYER_SELLER_RATIO_6H,
  MIN_VOLUME_ACCELERATION_RATIO,
  MIN_PRICE_DRIFT_6H_PCT,
  MAX_PRICE_DRIFT_6H_PCT,
} from '@/lib/accumulationRadar';

export const dynamicParams = false;
export const generateStaticParams = () => slugs.map((slug) => ({ slug }));
type Props = { params: Promise<{ slug: Slug }> };
export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  if (!slugs.includes(slug)) notFound();
  return pageMetadata(`/guides/${slug}`);
}

function RadarChecks() {
  const checks = [
    [
      'Buying activity',
      `At least 3 buys in one hour and 5 buyers in six hours. Buys must exceed ${MIN_BUY_SELL_RATIO_1H} times sells over one hour. Buyers must exceed ${MIN_BUYER_SELLER_RATIO_6H} times sellers over six hours.`,
    ],
    [
      'Trading volume',
      `The recent three-hour average must be at least ${MIN_VOLUME_ACCELERATION_RATIO} times the previous nine-hour average.`,
    ],
    [
      'Price change',
      `Six-hour change from ${MIN_PRICE_DRIFT_6H_PCT}% to +${MAX_PRICE_DRIFT_6H_PCT}%, inclusive.`,
    ],
    [
      'Liquidity',
      `Default reserve range of $${DEFAULT_MIN_LIQUIDITY_USD.toLocaleString('en-US')} to $${DEFAULT_MAX_LIQUIDITY_USD.toLocaleString('en-US')}. Daily volume must be below ${MAX_WASH_TRADING_VOL_RESERVE_RATIO} times reserves.`,
    ],
  ];
  return (
    <dl className="divide-y divide-terminal-border">
      {checks.map(([term, definition]) => (
        <div className="py-3" key={term}>
          <dt className="font-semibold text-terminal-accent">{term}</dt>
          <dd className="mt-1 text-sm text-terminal-secondary">{definition}</dd>
        </div>
      ))}
    </dl>
  );
}

export default async function Guide({ params }: Props) {
  const { slug } = await params;
  if (!slugs.includes(slug)) notFound();
  const guide = guides[slug];
  const path = `/guides/${slug}` as const;
  const faq = guide.sections.map(([q, a]) => ({
    '@type': 'Question',
    name: q,
    acceptedAnswer: { '@type': 'Answer', text: a },
  }));
  const faqLd = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq };
  return (
    <DashboardShell title="Guides">
      <SearchGraph path={path} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqLd).replace(/</g, '\u003c') }}
      />
      <main className="tm-page" style={{ maxWidth: 870 }}>
        <nav aria-label="Breadcrumb">
          <a href="/">Token Monitor</a> / <a href="/guides">Guides</a>
        </nav>
        <article className="grid gap-6">
          <h1>{pages[path][0]}</h1>
          <p>
            By Token Monitor · Reviewed <time dateTime="2026-12-14">14 December 2026</time>
          </p>
          <p>{guide.summary}</p>
          <a className="tm-action justify-self-start" href={guide.tool}>
            {guide.action} →
          </a>
          {guide.sections.map(([question, answer], i) => (
            <section key={question} className="grid gap-2">
              <h2>{question}</h2>
              <p>{answer}</p>
              {slug === 'buying-pressure' && i === 2 && <RadarChecks />}
            </section>
          ))}
          <section className="tm-card">
            <h2>Sources and methodology</h2>
            <a href={guide.url}>{guide.source} ↗</a>
            {slug === 'buying-pressure' && (
              <a href="https://github.com/devcodex2025/token-monitor/blob/hackathon/long-tail-2026/lib/accumulationRadar.ts">
                Review the scanner calculations ↗
              </a>
            )}
            <p>For research only. Data coverage varies by provider and trading venue.</p>
          </section>
        </article>
        <h2>Related guides</h2>
        {slugs
          .filter((s) => s !== slug)
          .map((s) => (
            <a key={s} href={'/guides/' + s}>
              {pages[`/guides/${s}`][0]} →
            </a>
          ))}
      </main>
    </DashboardShell>
  );
}
