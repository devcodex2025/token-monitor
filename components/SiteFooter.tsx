import React from 'react';
import { TMR } from '../lib/plans';

const sections = [
  [
    'Markets',
    ['Live monitor', '/monitor'],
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

function Landscape() {
  return (
    <svg className="tm-hills" viewBox="0 0 1200 150" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="tmSun" x2="0" y2="1">
          <stop stopColor="currentColor" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <circle cx="856" cy="102" r="75" fill="url(#tmSun)" opacity=".75" />
      <path
        d="M0 42 Q110 -5 250 72 T510 68 T740 75 T980 67 T1200 36 V150H0Z"
        fill="currentColor"
        opacity=".09"
      />
      {Array.from({ length: 22 }, (_, i) => (
        <path
          key={i}
          transform={'translate(0 ' + i * 4 + ')'}
          d={
            'M-10 35 C150 ' +
            (175 - i * 4) +
            ' 260 ' +
            (-40 + i * 6) +
            ' 435 82 S690 ' +
            (44 + i * 3) +
            ' 812 92 S1100 ' +
            (-50 + i * 5) +
            ' 1220 56'
          }
          fill="none"
          stroke="currentColor"
          opacity={0.6 - i * 0.024}
          strokeWidth=".85"
        />
      ))}
      <path
        fill="var(--foot)"
        d="M0 91L75 80L114 97L148 86L190 114L245 96L350 120L409 102L520 126L613 105L657 110L695 92L770 108L834 80L909 107L965 84L1030 92L1130 64L1200 86V150H0Z"
      />
    </svg>
  );
}
export default function SiteFooter() {
  return (
    <footer className="tm-footer">
      <Landscape />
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
