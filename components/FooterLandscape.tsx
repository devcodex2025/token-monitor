'use client';

import { useState } from 'react';

export default function FooterLandscape() {
  const [playing, setPlaying] = useState(false);

  return (
    <div className="tm-footer-landscape" data-playing={playing}>
      <div className="tm-footer-coin" aria-hidden="true">
        <div className="tm-footer-coin-motion">
          <span className="tm-footer-coin-face">$TMR</span>
          <span className="tm-footer-coin-face tm-footer-coin-back"><span className="tm-symbol" /></span>
        </div>
      </div>
      <svg className="tm-hills" viewBox="0 0 1200 150" preserveAspectRatio="none" aria-hidden="true">
        <path
          d="M0 42 Q110 -5 250 72 T510 68 T740 75 T980 67 T1200 36 V150H0Z"
          fill="currentColor"
          opacity=".09"
        />
        <g className="tm-footer-wave-motion" fill="none" stroke="currentColor" strokeWidth=".85">
          {Array.from({ length: 22 }, (_, i) => (
            <path
              key={i}
              transform={`translate(0 ${i * 4})`}
              d={`M-40 25 C150 ${175 - i * 4} 260 ${-40 + i * 6} 435 82 S690 ${44 + i * 3} 812 92 S1100 ${-50 + i * 5} 1240 56`}
              opacity={0.6 - i * 0.024}
            />
          ))}
        </g>
        <path
          fill="var(--foot)"
          d="M0 91L75 80L114 97L148 86L190 114L245 96L350 120L409 102L520 126L613 105L657 110L695 92L770 108L834 80L909 107L965 84L1030 92L1130 64L1200 86V150H0Z"
        />
      </svg>
      <button className="tm-footer-motion-button" type="button" onClick={() => setPlaying((value) => !value)}>
        <span className="tm-footer-motion-icon" aria-hidden="true" />
        {playing ? 'Stop animation' : 'Start animation'}
      </button>
    </div>
  );
}
