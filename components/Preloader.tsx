'use client';

import { type ReactNode, useEffect, useState } from 'react';
import { ThinkingOrb, type OrbSize, type OrbState } from 'thinking-orbs';
import { ShimmeringText } from '@/components/bklit/shimmering-text';

/**
 * Tracks whether the active Token Monitor theme is the Orange palette.
 */
export function useThemeAccent(): { isOrange: boolean; accentColor: string } {
  const [isOrange, setIsOrange] = useState(false);

  useEffect(() => {
    const sync = () => {
      setIsOrange(document.documentElement.dataset.theme === 'orange');
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
  }, []);

  return {
    isOrange,
    accentColor: isOrange ? '#ff883c' : '#48e1b0',
  };
}

interface OrbLoaderProps {
  state?: OrbState;
  size?: OrbSize;
  label?: string;
  speed?: number;
  className?: string;
}

/**
 * Inline or compact preloader powered by `thinking-orbs` (libraries.dev).
 */
export function OrbLoader({
  state = 'searching',
  size = 20,
  label,
  speed = 1,
  className = '',
}: OrbLoaderProps) {
  const { accentColor } = useThemeAccent();

  return (
    <span
      role="status"
      aria-live="polite"
      className={`inline-flex items-center gap-2 text-xs text-terminal-secondary ${className}`}
    >
      <ThinkingOrb
        state={state}
        size={size}
        theme="dark"
        color={accentColor}
        speed={speed}
        aria-label={label || 'Loading'}
      />
      {label ? <span>{label}</span> : null}
    </span>
  );
}

interface BeamCardProps {
  children: ReactNode;
  active?: boolean;
  size?: 'sm' | 'md' | 'line' | 'pulse-outside' | 'pulse-inner';
  strength?: number;
  borderRadius?: number;
  duration?: number;
  className?: string;
}

/**
 * Theme-aware `border-beam` wrapper (libraries.dev) for active or featured cards.
 */
export function BeamCard({
  children,
  active = true,
  size = 'md',
  strength = 0.55,
  borderRadius = 16,
  duration = 2.6,
  className = '',
}: BeamCardProps) {
  // Deterministic wrapper for SSR/hydration: border-beam generates unique
  // gradients that don't match server-rendered HTML.
  return (
    <div
      className={`w-full border border-terminal-border bg-terminal-panel/95 ${className}`}
      style={{ borderRadius: `${borderRadius}px` }}
      data-size={size}
      data-active={active ? 'true' : 'false'}
    >
      {children}
    </div>
  );
}

export function QuoteCardSkeleton({ count = 3 }: { count?: number }) {
  return (
    <>
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          aria-hidden="true"
          className="ws-quote tm-skeleton-card"
        >
          <div className="min-w-0 flex-1 space-y-2.5">
            <div className="flex items-center gap-2">
              <span className="tm-skeleton h-6 w-6 rounded-full" />
              <span className="tm-skeleton h-4 w-16 rounded" />
              <span className="tm-skeleton h-3 w-12 rounded" />
            </div>
            <span className="tm-skeleton block h-6 w-24 rounded" />
          </div>
          <span className="tm-skeleton h-11 w-28 shrink-0 rounded-lg" />
        </div>
      ))}
    </>
  );
}

export function MetricGridSkeleton({
  count = 4,
  columns = 'grid-cols-2 md:grid-cols-4',
}: {
  count?: number;
  columns?: string;
}) {
  return (
    <div aria-hidden="true" className={`grid gap-3 ${columns}`}>
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className="rounded-lg border border-terminal-border bg-terminal-panel p-4 space-y-2.5"
        >
          <span className="tm-skeleton block h-2.5 w-24 rounded" />
          <span className="tm-skeleton block h-6 w-28 rounded" />
        </div>
      ))}
    </div>
  );
}

export function CardGridSkeleton({
  count = 3,
  columns = 'grid-cols-1 md:grid-cols-3',
}: {
  count?: number;
  columns?: string;
}) {
  return (
    <div aria-hidden="true" className={`grid gap-3 ${columns}`}>
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className="rounded-xl border border-terminal-border bg-terminal-panel p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="tm-skeleton h-8 w-8 rounded-full" />
              <div className="space-y-1.5">
                <span className="tm-skeleton block h-3.5 w-24 rounded" />
                <span className="tm-skeleton block h-2.5 w-16 rounded" />
              </div>
            </div>
            <span className="tm-skeleton h-5 w-14 rounded-full" />
          </div>
          <div className="grid grid-cols-2 gap-2 pt-1">
            <span className="tm-skeleton h-9 rounded-md" />
            <span className="tm-skeleton h-9 rounded-md" />
          </div>
          <span className="tm-skeleton block h-2.5 w-full rounded" />
        </div>
      ))}
    </div>
  );
}

export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div
      aria-hidden="true"
      className="overflow-hidden rounded-lg border border-terminal-border bg-terminal-panel divide-y divide-terminal-border/60"
    >
      <div className="flex items-center gap-4 px-4 py-3 bg-terminal-bg/40">
        <span className="tm-skeleton h-3 w-28 rounded" />
        <span className="tm-skeleton h-3 w-20 rounded" />
        <span className="tm-skeleton h-3 w-24 rounded ml-auto" />
        <span className="tm-skeleton h-3 w-16 rounded" />
      </div>
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="flex items-center gap-4 px-4 py-3.5">
          <span className="tm-skeleton h-7 w-7 shrink-0 rounded-full" />
          <div className="flex-1 space-y-1.5">
            <span className="tm-skeleton block h-3.5 w-40 rounded" />
            <span className="tm-skeleton block h-2.5 w-24 rounded" />
          </div>
          <span className="tm-skeleton hidden sm:block h-4 w-20 rounded" />
          <span className="tm-skeleton h-4 w-16 rounded" />
        </div>
      ))}
    </div>
  );
}

export function ChartSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="rounded-xl border border-terminal-border bg-terminal-panel p-5 space-y-4"
    >
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <span className="tm-skeleton block h-3 w-28 rounded" />
          <span className="tm-skeleton block h-7 w-36 rounded" />
        </div>
        <div className="flex gap-1.5">
          <span className="tm-skeleton h-8 w-10 rounded-md" />
          <span className="tm-skeleton h-8 w-10 rounded-md" />
          <span className="tm-skeleton h-8 w-10 rounded-md" />
        </div>
      </div>
      <div className="flex h-48 items-end gap-2 pt-4 border-b border-terminal-border/60">
        {[34, 52, 46, 68, 61, 79, 64, 88, 72, 92, 81, 95].map((height, idx) => (
          <span
            key={idx}
            className="tm-skeleton flex-1 rounded-t"
            style={{ height: `${height}%` }}
          />
        ))}
      </div>
    </div>
  );
}

interface PreloaderPanelProps {
  title: string;
  subtitle?: string;
  state?: OrbState;
  variant?: 'cards' | 'table' | 'chart' | 'metrics' | 'none';
  rows?: number;
  beam?: boolean;
  className?: string;
}

/**
 * Full-panel preloader combining `ThinkingOrb` + `BorderBeam` from `libraries.dev`
 * with layout-matched shimmer skeletons to eliminate visual jumps.
 */
export function PreloaderPanel({
  title,
  subtitle,
  state = 'searching',
  variant = 'cards',
  rows = 3,
  beam = true,
  className = '',
}: PreloaderPanelProps) {
  const { accentColor } = useThemeAccent();

  const headerCard = (
    <div
      role="status"
      aria-live="polite"
      className="rounded-2xl border border-terminal-border bg-terminal-panel/95 px-6 py-7 flex flex-col sm:flex-row items-center gap-5 text-center sm:text-left"
    >
      <div className="relative flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-terminal-border/80 bg-terminal-bg/80">
        <ThinkingOrb
          state={state}
          size={64}
          theme="dark"
          color={accentColor}
          aria-label={title}
        />
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
          <ShimmeringText
            text={title}
            className="whitespace-normal text-sm font-semibold leading-snug [--color:rgb(var(--tm-text))] [--shimmering-color:var(--bright)]"
          />
        </div>
        {subtitle ? (
          <p className="text-xs text-terminal-muted leading-relaxed">{subtitle}</p>
        ) : null}
      </div>
    </div>
  );

  return (
    <div className={`space-y-4 ${className}`}>
      {beam ? (
        <BeamCard active size="md" strength={0.5} borderRadius={16}>
          {headerCard}
        </BeamCard>
      ) : (
        headerCard
      )}
      {variant === 'cards' && <CardGridSkeleton count={rows} />}
      {variant === 'table' && <TableSkeleton rows={rows} />}
      {variant === 'chart' && <ChartSkeleton />}
      {variant === 'metrics' && <MetricGridSkeleton count={rows} />}
    </div>
  );
}
