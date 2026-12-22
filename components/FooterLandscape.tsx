'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import HeroIcon from './HeroIcon';

// Each original cubic is split at its midpoint so crests and troughs can move separately.
// Each point stores x, y and the vertical spacing between successive lines.
const points = [
  [-40, 25, 4], [55, 100, 2], [130, 83.75, 3.5], [203.125, 64, 4.75],
  [276.25, 44.25, 6], [347.5, 21, 7], [435, 82, 4],
  [522.5, 143, 1], [586.25, 133.5, 1.75], [643.375, 114.75, 2.875],
  [700.5, 96, 4], [751, 68, 5.5], [812, 92, 4],
  [873, 116, 2.5], [945, 80.5, 3.75], [1019.25, 52.25, 4.75],
  [1093.5, 24, 5.75], [1170, 3, 6.5], [1240, 56, 4],
];

// Lower bounds on the spacing along the segments touching each anchor.
const spacing = [3, 3, 1.88, 1.88, 2.87, 3.3, 3.3];
const lineCount = 22;

function wavePaths(seconds: number) {
  const above = spacing.map(() => 0);
  const fade = Math.min(seconds / 0.8, 1);

  return Array.from({ length: lineCount }, (_, i) => {
    const offsets = spacing.map((gap, j) => {
      // Different, overlapping frequencies avoid a repeating ripple across rows.
      const seed = (i + 1) * 73.17 + (j + 1) * 31.63 + i * j * 9.37;
      const motion = 5 * Math.sin(seed + seconds * (1.3 + 0.6 * Math.sin(seed * 3))) +
        3 * Math.sin(seed * 2.7 - seconds * (2.1 + 0.8 * Math.cos(seed))) +
        2 * Math.sin(seed * 4.1 + seconds * 0.63);
      // Ease away from the previous line, keeping at least 1.5 SVG units clear.
      const limit = above[j] - gap + 1.5;
      const offset = i === 0 ? motion : motion + 2 * Math.log1p(Math.exp((limit - motion) / 2));
      above[j] = offset;
      return offset * fade;
    });

    // Moving both handles with their anchor keeps the tangent continuous.
    return points.map(([x, y, step], k) => {
      const dy = offsets[Math.round(k / 3)];
      return `${k === 0 ? 'M' : k === 1 ? 'C' : ''}${x} ${(y + i * step + dy).toFixed(3)}`;
    }).join(' ');
  });
}

function backgroundWave(t: number) {
  const controls = [
    [110 + 48 * Math.sin(t * 0.77), -5 + 24 * Math.sin(t * 1.13)],
    [390 - 26 * Math.sin(t * 0.61), 149 + 15 * Math.sin(t * 0.84)],
    [630 - 56 * Math.sin(t * 0.92), -13 - 19 * Math.sin(t * 0.73)],
    [850 + 32 * Math.sin(t * 0.58), 163 - 14 * Math.sin(t * 1.07)],
    [1110 + 40 * Math.sin(t * 1.05), -29 + 12 * Math.sin(t * 0.89) + 9 * (1 - Math.cos(t * 0.89))],
  ];

  // Join the quadratics at their midpoints so the moving peaks stay smooth.
  const curves = controls.map(([x, y], i) => {
    const next = controls[i + 1];
    const end = next ? `${(x + next[0]) / 2} ${(y + next[1]) / 2}` : '1200 36';
    return `Q${x} ${y} ${end}`;
  });
  return `M0 42 ${curves.join(' ')} V150H0Z`;
}

function FooterWaves({ playing }: { playing: boolean }) {
  const background = useRef<SVGPathElement>(null);
  const group = useRef<SVGGElement>(null);
  const elapsed = useRef(0);

  useEffect(() => {
    if (!playing || !group.current) return;
    const lines = group.current.querySelectorAll('path');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame: number;
    let previous = performance.now();
    function draw(now: number) {
      elapsed.current += Math.min(now - previous, 64) / 1000;
      previous = now;
      background.current?.setAttribute('d', backgroundWave(elapsed.current));
      const paths = wavePaths(elapsed.current);
      lines.forEach((line, i) => line.setAttribute('d', paths[i]));
      frame = requestAnimationFrame(draw);
    }
    function updateMotion() {
      cancelAnimationFrame(frame);
      if (!reduced.matches) frame = requestAnimationFrame(draw);
    }
    updateMotion();
    reduced.addEventListener('change', updateMotion);
    return () => {
      cancelAnimationFrame(frame);
      reduced.removeEventListener('change', updateMotion);
    };
  }, [playing]);

  return (
    <>
      <path ref={background} d={backgroundWave(0)} fill="currentColor" opacity=".09" />
      <g ref={group} fill="none" stroke="currentColor" strokeWidth=".85">
        {wavePaths(0).map((path, i) => (
          <path key={i} d={path} opacity={0.6 - i * 0.024} />
        ))}
      </g>
    </>
  );
}

export default function FooterLandscape() {
  const [playing, setPlaying] = useState(false);

  return (
    <div className="tm-footer-landscape" data-playing={playing}>
      <div className="tm-footer-coin" aria-hidden="true">
        <div className="tm-footer-coin-motion">
          <div className="tm-footer-coin-spin">
            {Array.from({ length: 48 }, (_, i) => (
              <span
                key={i}
                className="tm-footer-coin-edge"
                style={{ '--angle': `${i * 7.5}deg` } as CSSProperties}
              />
            ))}
            <span className="tm-footer-coin-face">$TMR</span>
            <span className="tm-footer-coin-face tm-footer-coin-back"><span className="tm-symbol" /></span>
          </div>
        </div>
      </div>
      <svg className="tm-hills" viewBox="0 0 1200 150" preserveAspectRatio="none" aria-hidden="true">
        <FooterWaves playing={playing} />
        <path
          fill="var(--foot)"
          d="M0 91L75 80L114 97L148 86L190 114L245 96L350 120L409 102L520 126L613 105L657 110L695 92L770 108L834 80L909 107L965 84L1030 92L1130 64L1200 86V150H0Z"
        />
      </svg>
      <button
        className="tm-footer-motion-button"
        type="button"
        aria-label={playing ? 'Pause animation' : 'Play animation'}
        onClick={() => setPlaying((value) => !value)}
      >
        <HeroIcon name={playing ? 'pause' : 'play'} />
      </button>
    </div>
  );
}
