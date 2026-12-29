'use client';

// React Bits cdb3385, adapted for links, theme variables and reduced motion.
// https://github.com/DavidHDev/react-bits/tree/cdb3385/src/ts-default
import { useInView, useMotionValue, useReducedMotion, useSpring } from 'motion/react';
import { useEffect, useRef, type ComponentProps } from 'react';

export function SpotlightCard(props: ComponentProps<'a'>) {
  return <a {...props} className={'card-spotlight ' + props.className}
    onMouseMove={event => {
      const card = event.currentTarget;
      const rect = card.getBoundingClientRect();
      card.style.setProperty('--mouse-x', event.clientX - rect.left + 'px');
      card.style.setProperty('--mouse-y', event.clientY - rect.top + 'px');
    }} />;
}

export function FadeContent(props: ComponentProps<'div'>) {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref, { once: true });
  return <div {...props} ref={ref} data-reveal={visible} />;
}

// Only animate non-price KPIs. Keep the final value available to assistive tech.
export function CountUp({ to }: { to: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const visible = useInView(ref, { once: true });
  const reduced = useReducedMotion();
  const value = useMotionValue(0);
  const spring = useSpring(value, { damping: 32, stiffness: 260 });
  useEffect(() => {
    if (!visible || reduced) return;
    const format = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
    const off = spring.on('change', n => {
      if (ref.current) ref.current.textContent = format.format(n);
    });
    value.set(to);
    return off;
  }, [visible, reduced, value, spring, to]);
  return <><span className="sr-only">{to}</span><span aria-hidden ref={ref}>{to.toLocaleString('en-US')}</span></>;
}
