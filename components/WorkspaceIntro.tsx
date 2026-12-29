import HeroIcon from './HeroIcon';

const steps = [
  {
    title: 'Build with an AI Skill',
    detail: 'Give your AI assistant the assets and weights you want. Get a portfolio JSON file.',
    icon: <path d="M10 3c0 6-2 9-8 9 6 0 8 3 8 9 0-6 2-9 8-9-6 0-8-3-8-9Zm9-1v6m-3-3h6m-3 11v5m-2.5-2.5h5" />,
    links: [['Download AI Skill', '/skills/token-monitor-portfolio/SKILL.md']],
  },
  {
    title: 'Import',
    detail: 'Upload your JSON to a Premium demo portfolio. Review prices and allocations.',
    icon: <path d="M12 3v12m-5-5 5 5 5-5M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4" />,
    links: [['Tokens', '/portfolios/crypto#json-import'], ['Stocks', '/portfolios/stocks#json-import']],
  },
  {
    title: 'Track in Real Time',
    detail: 'Follow buys, sells and liquidity changes as they happen on Solana.',
    icon: <path d="M2 12h5l3-9 4 18 3-9h5" />,
    links: [['Live Monitor', '/monitor'], ['Early Radar', '/early-radar']],
  },
  {
    title: 'Buy in One Click',
    detail: 'Confirm the reviewed batch in one click. All purchases use virtual USD.',
    icon: <path d="m5 5 15 6-6 2 5 6-2 2-5-6-3 6L5 5Zm0-4v1M1 5h1m8-3-1 1M2 10l1-1" />,
    links: [['Demo portfolios', '/portfolios']],
  },
] as const;

export default function WorkspaceIntro() {
  return (
    <section className="ws-intro" aria-labelledby="intro-title">
      <h1 id="intro-title">Solana token tracker</h1>
      <p>Build and test portfolios of Solana tokens and tokenized stocks with virtual money.</p>
      <ol aria-label="How Token Monitor works">
        {steps.map(({ title, detail, icon, links }) => (
          <li key={title}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{icon}</svg>
            <h2>{title}</h2>
            <p>{detail}</p>
            <div>
              {links.map(([label, href]) => (
                <a key={href} href={href} download={href.endsWith('.md') ? 'SKILL.md' : undefined}>
                  {label}{href.endsWith('.md') ? <span aria-hidden="true">↓</span> : <HeroIcon name="ArrowUpRight" />}
                </a>
              ))}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
