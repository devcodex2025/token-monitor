import React from 'react';
import { TMR } from '../lib/plans';
import FooterLandscape from './FooterLandscape';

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
                <a key={href} href={href}>
                  {label}
                  {href.startsWith('https:') ? ' ↗' : ''}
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
