'use client';

// React Bits Rubber Segment, adapted for equal-width Next.js tabs.
// https://reactbits.dev/r/RubberSegment-TS-CSS.json (2026 license in HoldButton.LICENSE.md)
import Link from 'next/link';
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react';
import { useEffect, useRef, type ReactNode } from 'react';
import styles from './RubberSegment.module.css';

type Item = { id: string; label: ReactNode; href: string };

export default function RubberSegment({ items, value, label, panelId }: {
  items: Item[];
  value: string;
  label: string;
  panelId: string;
}) {
  const index = items.findIndex(item => item.id === value);
  const slot = 100 / items.length;
  const reduce = useReducedMotion();
  const edgeL = useMotionValue(index * slot);
  const edgeR = useMotionValue((index + 1) * slot);
  const clipPath = useTransform(() =>
    `inset(0 ${Math.max(0, 100 - edgeR.get())}% 0 ${Math.max(0, edgeL.get())}% round 24px)`);
  const previous = useRef(index);
  const links = useRef<(HTMLAnchorElement | null)[]>([]);

  useEffect(() => {
    const from = previous.current;
    previous.current = index;
    const left = index * slot;
    const right = left + slot;
    if (reduce || from === index) {
      edgeL.jump(left);
      edgeR.jump(right);
      return;
    }
    // Stretch the leading edge, then hand off to the spring before it lands.
    const stretch = 1 / Math.sqrt(Math.abs(index - from));
    const tween = { duration: 0.19, ease: [0.23, 1, 0.32, 1] as const };
    animate(edgeL, left + Math.min(0, from - index) * slot * stretch, tween);
    animate(edgeR, right + Math.max(0, from - index) * slot * stretch, tween);
    const handoff = setTimeout(() => {
      const spring = { type: 'spring' as const, duration: 0.3, bounce: 0 };
      animate(edgeL, left, spring);
      animate(edgeR, right, spring);
    }, 105);
    return () => {
      clearTimeout(handoff);
      edgeL.stop();
      edgeR.stop();
    };
  }, [index, slot, reduce, edgeL, edgeR]);

  return (
    <div role="tablist" aria-label={label} className={styles.track}>
      {items.map((item, i) => (
        <Link key={item.id} ref={el => { links.current[i] = el; }}
          href={item.href} prefetch={false} scroll={false} className={styles.item}
          role="tab" id={item.id} aria-controls={panelId} aria-selected={i === index}
          tabIndex={i === index ? 0 : -1}
          onKeyDown={event => {
            const count = items.length;
            const next = event.key === 'ArrowRight' ? (i + 1) % count
              : event.key === 'ArrowLeft' ? (i + count - 1) % count
              : event.key === 'Home' ? 0 : event.key === 'End' ? count - 1
              : event.key === ' ' ? i : null;
            if (next === null) return;
            event.preventDefault();
            links.current[next]?.focus();
            if (next !== index) links.current[next]?.click();
          }}>
          {item.label}
        </Link>
      ))}
      <motion.div className={styles.thumb} aria-hidden="true" style={{ clipPath }}>
        {items.map(item => <span key={item.id} className={styles.item}>{item.label}</span>)}
      </motion.div>
    </div>
  );
}
