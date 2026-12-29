import { SpotlightCard } from '@/components/react-bits/Effects';
import DashboardShell from '@/components/DashboardShell';
import SearchGraph from '@/components/SearchGraph';
import { pageMetadata, pages } from '@/lib/search';
import { guides, slugs } from './content';

export const metadata = pageMetadata('/guides');

export default function Guides() {
  return (
    <DashboardShell title="Guides">
      <SearchGraph path="/guides" />
      <main className="tm-page">
        <a href="/">Token Monitor / Guides</a>
        <h1>Solana token research guides</h1>
        <p>
          Start with a mint address or explore new pools. Each guide explains how to read the figures in
          Token Monitor and where the data can fall short.
        </p>
        <div className="guide-library">
          {slugs.map((slug) => (
            <SpotlightCard className="tm-card hover:border-terminal-accent" key={slug} href={'/guides/' + slug}>
              <h2>{pages[`/guides/${slug}`][0]}</h2>
              <p>{guides[slug].summary}</p>
              <span className="text-terminal-link">Read guide →</span>
            </SpotlightCard>
          ))}
        </div>
      </main>
    </DashboardShell>
  );
}
