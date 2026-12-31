const tint = { fill: 'currentColor', fillOpacity: 0.16 };
const solid = { fill: 'currentColor', stroke: 'none' };

const icons = {
  // Workspace
  Home: (
    <>
      <path {...tint} d="M3.5 10.5 12 3l8.5 7.5V19a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z" />
      <path d="M9 16.5h6" />
    </>
  ),
  'Smart Money': (
    <>
      <ellipse {...tint} cx="9" cy="10" rx="6.5" ry="3" />
      <path d="M2.5 10v8c0 4 13 4 13 0v-8M2.5 14c0 4 13 4 13 0" />
      <path {...solid} d="M18 1c.7 3.1 1.7 4.3 5 5-3.3.7-4.3 1.9-5 5-.7-3.1-1.7-4.3-5-5 3.3-.7 4.3-1.9 5-5Z" />
    </>
  ),
  'Live Monitor': (
    <>
      <path d="M2 12h4l3-8 5 16 3-8h3" />
      <circle {...solid} cx="20" cy="12" r="2.2" />
    </>
  ),
  'Early Radar': (
    <>
      <path d="M21.5 12a9.5 9.5 0 1 1-9.5-9.5M17 12a5 5 0 1 1-5-5M12 12l7-7" />
      <circle {...solid} cx="12" cy="12" r="2" />
    </>
  ),
  'Wallet Radar': (
    <>
      <path {...tint} d="M3 7.5C3 9 4 10 5.5 10H19a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
      <path d="M3 8q0-2 2-2.5l5-1M15 2.5a7 7 0 0 1 6.5 5M14.5 6a3.5 3.5 0 0 1 3 2" />
      <circle {...solid} cx="16.5" cy="15.5" r="1.6" />
    </>
  ),

  // Crypto analytics
  'Market Overview': (
    <>
      <path {...tint} d="M3 16l5.5-6 4 3.5L21 5v15H3Z" stroke="none" />
      <path d="M3 16l5.5-6 4 3.5L21 5M15 5h6v6M3 20h18" />
    </>
  ),
  'Token Discovery': (
    <>
      <circle cx="10.5" cy="10.5" r="7.5" />
      <path {...tint} d="m10.5 7 3.5 3.5-3.5 3.5L7 10.5Z" />
      <path d="M16 16l5 5" />
    </>
  ),
  'Token Lifecycle': (
    <>
      <path d="M3 10a9 9 0 0 1 17-2m0-5v5h-5m6 6a9 9 0 0 1-17 2m0 5v-5h5" />
      <circle {...tint} cx="12" cy="12" r="3" />
    </>
  ),
  Launchpads: (
    <>
      <path {...tint} d="M6.5 12.5Q11 3 21 3q0 10-9.5 14.5Z" />
      <path d="m9 8.5-4 .5-3 4.5 5.5.5m8-1-1 6-4 3-.5-6M6 18l-3 3" />
      <circle {...solid} cx="15.5" cy="8.5" r="1.7" />
    </>
  ),
  'Liquidity Pools': (
    <>
      <path {...tint} d="M6 12C6 9 10 4 12 2c2 2 6 7 6 10a6 6 0 0 1-12 0Z" />
      <path d="M2 20q2.5-2 5 0t5 0 5 0 5 0M9 12q0 2 2 2.5" />
    </>
  ),
  Narratives: (
    <>
      <path {...tint} d="M6 4h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-7l-5 3v-3a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3Z" />
      <path d="M7 9h10M7 13h6" />
    </>
  ),
  'Market Events': (
    <>
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M8 3v4m8-4v4M3 10h18" />
      <path {...solid} d="m13 10.5-5 6h3l-.5 4 5.5-6h-3.5Z" />
    </>
  ),

  // Tokenized assets
  'Tokenized Stocks': (
    <>
      <path {...tint} d="m12 2 9 5v10l-9 5-9-5V7Z" />
      <path d="M8 15v-3m4 3V8m4 7v-5" />
    </>
  ),
  'New Listings': (
    <>
      <path d="M4 5h16M4 10h9M4 15h5M4 20h5" />
      <path d="M17 12v9m-4.5-4.5h9" strokeWidth="2.3" />
    </>
  ),
  Issuers: (
    <>
      <path {...tint} d="M4 21V6l10-3v18Z" />
      <path d="M2 21h20m-2 0V10l-6-2M8 9h2m-2 4h2m-2 4h2" />
    </>
  ),
  'Market Analytics': (
    <>
      <path d="M5 7v4m0 6v4m7-18v3m0 8v4m7-12v3m0 7v4" />
      <rect x="3" y="11" width="4" height="6" rx="1" />
      <rect {...tint} x="10" y="6" width="4" height="8" rx="1" />
      <rect x="17" y="9" width="4" height="7" rx="1" />
    </>
  ),
  'Compare Stocks': (
    <>
      <path {...tint} stroke="none" d="M2 14l3-5 4 2v8H2Zm13-5 3 4 4-6v12h-7Z" />
      <path d="M12 3v18M2 14l3-5 4 2m6-2 3 4 4-6M2 19h7m6 0h7" />
    </>
  ),
  'Price Divergence': (
    <path d="M2 12h4c7 0 7-7 14-7m-4-3 5 3-4 4M6 12c7 0 7 7 14 7m-4 3 5-3-4-4" />
  ),
  'After-Hours': (
    <>
      <path {...tint} d="M11 3a9.2 9.2 0 1 0 10 12A9 9 0 0 1 11 3Z" />
      <path d="M17 4v6l4-2" />
    </>
  ),
  Adoption: (
    <>
      <circle {...tint} cx="8" cy="8" r="3.5" />
      <path d="M2 20a6 6 0 0 1 12 0M14 5a3.5 3.5 0 0 1 0 6.5M15.5 14A6 6 0 0 1 21 20" />
    </>
  ),
  'TradFi vs DeFi': (
    <>
      <path d="m2 9 5.5-4 5.5 4ZM4.5 12v5m6-5v5M2 20h11m4-13 3 5-3 6" />
      <g {...solid}>
        <circle cx="17" cy="6" r="2.2" />
        <circle cx="20.5" cy="12" r="2.2" />
        <circle cx="17" cy="18" r="2.2" />
      </g>
    </>
  ),

  // Research
  'Solana guides': (
    <>
      <path {...tint} d="M12 6Q7 3 2.5 4.5v14Q7 17 12 20Z" />
      <path d="M12 6q5-3 9.5-1.5v14Q17 17 12 20" />
      <path {...solid} d="M6.5 8h4L9 9.8H5Zm-1.5 3h4l1.5 1.8h-4Zm1.5 3h4L9 15.8H5Z" />
    </>
  ),
  'Research Reports': (
    <>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v2M7 7h5m-5 4h1" />
      <circle {...tint} cx="15" cy="14.5" r="4.5" />
      <path d="m18.5 18 3 3" />
    </>
  ),
  'Compare Tokens': (
    <>
      <circle cx="7.5" cy="7.5" r="5" />
      <circle {...tint} cx="16.5" cy="16.5" r="5" />
      <path d="M16 4q4 0 4 4m-12 12q-4 0-4-4" />
      <path {...solid} d="m7.5 5 2.5 2.5L7.5 10 5 7.5Z" />
    </>
  ),
  Reports: (
    <>
      <path d="M4.5 5a2 2 0 0 1 2-2h7l6 6v10a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2Z" />
      <path {...tint} d="M13.5 3v6h6Z" />
      <path d="M8.5 17v-2m3.5 2v-5m3.5 5v-3" />
    </>
  ),

  // Personal account
  'My Dashboard': (
    <>
      <rect {...tint} x="3" y="3" width="7" height="11" rx="1.5" />
      <rect x="14" y="3" width="7" height="6" rx="1.5" />
      <rect x="3" y="18" width="7" height="3" rx="1.5" />
      <rect x="14" y="13" width="7" height="8" rx="1.5" />
    </>
  ),
  'Demo Portfolios': (
    <>
      <rect {...tint} x="2.5" y="7" width="19" height="13" rx="2.5" />
      <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <path {...solid} d="M10 10v7l6-3.5Z" />
    </>
  ),
  'Portfolio Tracker': (
    <>
      <path d="M10 4a8.7 8.7 0 1 0 10 10H10Z" />
      <path {...tint} d="M14 2.5a8.5 8.5 0 0 1 7.5 8H14Z" />
    </>
  ),
  Watchlists: (
    <>
      <path d="M2 12Q6 5 12 5t10 7q-4 7-10 7T2 12Z" />
      <circle {...tint} cx="12" cy="12" r="3.5" />
    </>
  ),
  Alerts: (
    <>
      <path {...tint} d="M4 17c4-5-.5-13 8-13s4 8 8 13Z" />
      <path d="M12 2v2m-2 16q2 2 4 0M5 4 2.5 8M19 4l2.5 4" />
    </>
  ),
  Settings: (
    <>
      <path d="M10 2.5h4l.7 2.7 2 1.2 2.7-.7 2 3.5-2 2v2l2 2-2 3.5-2.7-.7-2 1.2-.7 2.3h-4l-.7-2.3-2-1.2-2.7.7-2-3.5 2-2v-2l-2-2 2-3.5 2.7.7 2-1.2Z" />
      <circle {...tint} cx="12" cy="12" r="3.2" />
    </>
  ),
  'Plans & pricing': (
    <>
      <path {...tint} d="M3 5a2 2 0 0 1 2-2h7l9 9a1.5 1.5 0 0 1 0 2l-7 7a1.5 1.5 0 0 1-2 0l-9-9Z" />
      <circle {...solid} cx="8" cy="8" r="1.8" />
    </>
  ),
  '$TMR token': (
    <>
      <path d="M4 16A6.5 6.5 0 0 1 8.5 5H16m4 3a6.5 6.5 0 0 1-4.5 11H8" />
      <path d="m3 20 6-8 3 3 4-6 2 2 4-7" />
    </>
  ),
} as const;

export default function SidebarIcon({ name }: { name: keyof typeof icons }) {
  return (
    <svg
      className="tm-icon"
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {icons[name]}
    </svg>
  );
}
