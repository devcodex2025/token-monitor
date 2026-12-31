'use client';

import { useReducedMotion } from 'motion/react';
import { useId, useState } from 'react';
import type { marketOverview } from '@/lib/coingecko';
import AssetLogo from './AssetLogo';
import { ParticleReveal } from './bklit/charts/particle-reveal';
import { PieChart } from './bklit/charts/pie-chart';
import { PieSlice } from './bklit/charts/pie-slice';
import { ShimmeringText } from './bklit/shimmering-text';
import {
  buildSparklineAreaPath, buildSparklineLinePath, computeSparklineDomain,
  computeSparklineLayout, sparklineIndexAtX,
} from './bklit/charts/sparkline-geometry';

type Quotes = Awaited<ReturnType<typeof marketOverview>>;
const palette = ['var(--ember)', 'rgb(var(--tm-secondary))', 'rgb(var(--tm-outline))'];
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', style: 'currency', currency: 'USD' });
const usd = (price: number) => price.toLocaleString('en-US', { style: 'currency', currency: 'USD' });

export function Sparkline({ points, large = false }: { points: number[]; large?: boolean }) {
  const fill = useId();
  const [cursor, setCursor] = useState<number | null>(null);
  if (points.length < 2) return <span className="text-xs text-terminal-muted">No history</span>;
  const width = large ? 600 : 132;
  const height = large ? 140 : 46;
  const options = { width, height, kind: 'point' as const, count: points.length,
    padding: { top: 8, bottom: 8, left: 6, right: 6 }, domain: computeSparklineDomain(points) };
  const layout = computeSparklineLayout(points, options);
  const point = layout.points[cursor ?? -1] ?? layout.points[points.length - 1];
  return <svg viewBox={`0 0 ${width} ${height}`} role="img"
    aria-label={`7-day price history from ${usd(points[0])} to ${usd(points[points.length - 1])}`}
    onPointerLeave={() => setCursor(null)}
    onPointerMove={large ? event => {
      const rect = event.currentTarget.getBoundingClientRect();
      setCursor(sparklineIndexAtX((event.clientX - rect.left) * width / rect.width, options));
    } : undefined}>
    <defs><linearGradient id={fill} x2="0" y2="1">
      <stop stopColor="var(--ember)" stopOpacity=".32"/><stop offset="1" stopColor="var(--ember)" stopOpacity="0"/>
    </linearGradient></defs>
    {large && [30,70,110].map(y => <path key={y} d={`M0 ${y}h600`} stroke="var(--edge)" strokeDasharray="4 6"/>)}
    <path d={buildSparklineAreaPath(layout.points, 'monotone', height)} fill={`url(#${fill})`}/>
    <path d={buildSparklineLinePath(layout.points, 'monotone')} fill="none" stroke="var(--ember)" strokeWidth={large ? 2.6 : 1.7}/>
    {large && <>
      <path d={`M${point.x} 0v140`} stroke="var(--soft)" strokeDasharray="3 4"/>
      <circle cx={point.x} cy={point.y} r="5" fill="var(--ember)" stroke="rgb(var(--tm-panel))" strokeWidth="2"/>
      {cursor !== null && <g transform={`translate(${Math.max(65, Math.min(535,point.x))},${point.y < 50 ? point.y + 28 : point.y - 26})`}>
        <rect x="-64" y="-17" width="128" height="34" rx="12" fill="rgb(var(--tm-text))"/>
        <text textAnchor="middle" y="6" fill="rgb(var(--tm-bg))" fontSize="18">{usd(point.value)}</text>
      </g>}
    </>}
  </svg>;
}

export default function MarketPulse({ quotes }: { quotes: Quotes | null | undefined }) {
  const reduced = useReducedMotion();
  const [hover, setHover] = useState<number | null>(null);
  const [selectedVolume, setVolume] = useState<string | null>(null);
  const [symbol, select] = useState('SOL');
  const active = quotes?.find(q => q.symbol === symbol) ?? quotes?.[0];
  if (!active || !quotes) return <section className="pulse-empty" role="status">
    {quotes === undefined ? <ShimmeringText text="Loading market prices…" /> : 'Market data unavailable'}
  </section>;
  const slices = quotes.map((q,i) => ({ label: q.symbol, value: q.volume ?? 0, color: palette[i] }));
  const total = slices.reduce((sum,s) => sum + s.value, 0);
  const preview = hover === null ? undefined : slices[hover];
  const selected = slices.findIndex(slice => slice.label === selectedVolume);
  const volume = slices[selected]?.value ?? total;
  const label = slices[selected]?.label ?? 'Total';
  const complete = total > 0 && quotes.every(q => q.volume != null && Number.isFinite(q.volume) && q.volume >= 0);
  return <section className="pulse" aria-label="Crypto markets">
    <div className="pulse-price">
      <div className="pulse-row">
        <h2><AssetLogo src={active.image} symbol={active.symbol} size={30}/>{active.name}</h2>
        <div className="pulse-switch" role="group" aria-label="Chart asset">
          {quotes.map(q => <button key={q.id} aria-pressed={active === q} onClick={() => select(q.symbol)}>{q.symbol}</button>)}
        </div>
      </div>
      <div className="pulse-value" aria-live="polite"><a href={'/markets/' + active.id}>{usd(active.price)}</a>
        {active.change !== null && <span data-loss={active.change < 0}>{active.change > 0 ? '+' : ''}{active.change.toFixed(2)}% · 24h</span>}
      </div>
      <div className="pulse-row text-xs text-terminal-muted">
        <span>Market cap {active.marketCap == null ? '—' : compact.format(active.marketCap)}</span>
        <span>7-day price · USD</span>
      </div>
      <Sparkline key={active.id} points={active.points} large/>
      <div className="pulse-row text-xs text-terminal-muted"><span>7 days ago</span>
        <a className="text-terminal-link" href={'/markets/' + active.id}>Open {active.symbol} chart ↗</a>
      </div>
    </div>
    <div className="pulse-volume">
      <h2>Volume split <small>24h · {quotes.length} assets</small></h2>
      {complete && <div className="pulse-ring" role="group" aria-label="24-hour volume in USD"
        onPointerMove={event => {
          const ring = event.currentTarget;
          const bounds = ring.getBoundingClientRect();
          ring.dataset.tipBelow = String(event.clientY < bounds.top + bounds.height / 2);
        }}
        onKeyDown={event => { if (event.key === 'Escape') setHover(null); }}
      >
        <ParticleReveal bleed={28} spread={64} maxParticles={2400} flight={[350, 850]} leadIn={240}>
          <PieChart hoveredIndex={selected < 0 ? hover : selected} onHoverChange={setHover} data={slices} size={164} innerRadius={53} padAngle={0.04} cornerRadius={4}>
            {slices.map((s, i) => (
              <PieSlice key={s.label} index={i} animate={!reduced} hoverOffset={reduced ? 0 : 5}
                selection={{
                  label: s.label + ' volume ' + usd(s.value),
                  pressed: i === selected,
                  toggle: () => setVolume(i === selected ? null : s.label),
                }}
              />
            ))}
          </PieChart>
        </ParticleReveal>
        {preview && (
          <div className="pulse-tooltip" role="tooltip">
            <div><strong>{preview.label}</strong> · 24h volume · {(preview.value / total * 100).toFixed(1)}%</div>
            <b>{usd(preview.value)}</b>
          </div>
        )}
        <button type="button" className="pulse-total" onClick={() => setVolume(null)}
          disabled={selected < 0} title={usd(volume)} aria-label="Show total volume">
          <span aria-live="polite" aria-atomic="true">
            {compact.format(volume)}<small>{label}</small>
          </span>
        </button>
      </div>}
      {quotes.map((q,i) => <a key={q.id} className="pulse-row" href={'/markets/' + q.id} aria-label={q.symbol + ' price chart, ' + usd(q.price) + (complete ? ', volume share ' + (slices[i].value / total * 100).toFixed(1) + '%' : '')}>
        <span className="pulse-asset"><i aria-hidden style={{ background: palette[i] }}/>
          <AssetLogo src={q.image} symbol={q.symbol} size={22}
            fallback={q.id === 'solana' ? '/logos/solana-logomark.png' :
              q.id === 'bitcoin' ? '/logos/tokens/btc.png' : q.id === 'ethereum' ? '/logos/tokens/eth.png' : undefined}/>
          {q.symbol}
        </span>
        <small>{complete ? (slices[i].value / total * 100).toFixed(1) + '%' : '—'}</small>
        <b>{usd(q.price)}</b>
        {q.change !== null && <small style={{color: q.change < 0 ? '#ff868e' : '#63df9c'}}>{q.change > 0 ? '+' : ''}{q.change.toFixed(2)}%</small>}
      </a>)}
      {!complete && <small>Volume breakdown unavailable</small>}
    </div>
  </section>;
}
