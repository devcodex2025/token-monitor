import React from 'react';
import { TMR } from '../lib/plans';
import FooterLandscape from './FooterLandscape';

const icons: Record<string, React.ReactNode> = {
  GitHub: <path d="M9 21v-3c-4 1-4-2-6-2m12 5v-4c0-1-.4-1.6-1-2 4-.5 6-2 6-6 0-1-.4-2-1.3-3 .3-1 .3-2 0-3-1.3 0-2.5.6-3.5 1.3a13 13 0 0 0-6.4 0C7.8 3.6 6.6 3 5.3 3c-.3 1-.3 2 0 3C4.4 7 4 8 4 9c0 4 2 5.5 6 6-.6.4-1 1-1 2" />,
  Bags: <path d="M9 7 6 3l4 1 2-2 2 2 4-1-3 4H9Zm0 0c-9 9-6 14 3 14s12-5 3-14m-1 5h-3a1.3 1.3 0 0 0 0 2.6h2a1.3 1.3 0 0 1 0 2.6h-3m2-6.7v1.3m0 5.5v1.2" />,
  Photon: <path d="M3 13h4v8H3zM10 8h4v13h-4zM17 3h4v18h-4z" />,
  Axiom: <path d="m3 19 9-15 9 15H3Zm4-6h10m-7 6 5-9" />,
  Solscan: <><circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5M8 12v-2m3 2V7m3 5V9"/></>,
};

const sections = [
  [
    'Markets',
    ['Live monitor', '/monitor'],
    ['Solana wallet tracker', '/smart-money'],
    ['Early Radar', '/early-radar'],
    ['Discover tokens', '/analytics/discovery'],
    ['Tokenized stocks', '/stocks'],
    ['Compare tokens', '/compare'],
  ],
  [
    'Workspace',
    ['Watchlist', '/watchlist'],
    ['Demo portfolios', '/portfolios'],
    ['Alerts', '/alerts'],
    ['Research guides', '/guides'],
  ],
  [
    'Token Monitor',
    ['Plans & pricing', '/pricing'],
    ['About $TMR', '/tmr'],
    ['Account', '/account'],
    ['GitHub', 'https://github.com/devcodex2025/token-monitor'],
  ],
  [
    'Explore $TMR',
    ['Bags', 'https://bags.fm/' + TMR],
    ['Photon', 'https://photon-sol.tinyastro.io/en/lp/' + TMR],
    ['Axiom', 'https://axiom.trade/t/' + TMR],
    ['Solscan', 'https://solscan.io/token/' + TMR],
  ],
] as const;

export default function SiteFooter() {
  return (
    <footer className="tm-footer">
      <FooterLandscape />
      <div className="tm-footbody">
        <div className="tm-footgrid">
          <div>
            <a href="/" className="tm-word">
              <span className="tm-brand-icon" aria-hidden="true" />
              Token<span>Monitor</span>
            </a>
            <p>Follow Solana trades, compare assets and test ideas with virtual funds.</p>
            <a href="/pricing" className="tm-action">
              Compare plans →
            </a>
          </div>
          {sections.map(([title, ...links]) => (
            <div key={title}>
              <h3>{title}</h3>
              {links.map(([label, href]) => (
                <a key={href} href={href} className={icons[label] ? "tm-service" : undefined}>
                  {icons[label] && (
                    <svg aria-hidden="true" className="tm-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      {icons[label]}
                    </svg>
                  )}
                  {label}
                  {href.startsWith('https:') && <span aria-hidden="true">↗</span>}
                </a>
              ))}
            </div>
          ))}
        </div>
        <div className="tm-bottom">
          <span>© {new Date().getFullYear()} Token Monitor</span>
          <a href="https://www.coingecko.com/en/api">Data provided by CoinGecko ↗</a>
          <a href="#top">Back to top ↑</a>
        </div>
      </div>
    </footer>
  );
}
