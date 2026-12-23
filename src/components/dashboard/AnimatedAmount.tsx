'use client';

import { useEffect, useRef, useState } from 'react';
import { formatCents } from '@/lib/format';

const DURATION_MS = 900;

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/** Cuenta de 0 al valor real. El valor mostrado al terminar es exactamente `cents` (entero). */
export function useCountUp(target: number): number {
  const [value, setValue] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    if (!Number.isSafeInteger(target) || prefersReducedMotion()) {
      from.current = target;
      setValue(target);
      return;
    }
    const start = performance.now();
    const origin = from.current === target ? 0 : from.current;
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / DURATION_MS);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(t >= 1 ? target : Math.round(origin + (target - origin) * eased));
      if (t < 1) frame = requestAnimationFrame(tick);
      else from.current = target;
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return value;
}

export function AnimatedAmount({ cents, currency = 'COP', className }: { cents: number; currency?: string; className?: string }) {
  const shown = useCountUp(cents);
  return (
    <span className={className}>
      <span aria-hidden="true">{formatCents(shown, currency)}</span>
      <span className="sr-only">{formatCents(cents, currency)}</span>
    </span>
  );
}

export function AnimatedCount({ value, className }: { value: number; className?: string }) {
  const shown = useCountUp(value);
  return (
    <span className={className}>
      <span aria-hidden="true">{shown}</span>
      <span className="sr-only">{value}</span>
    </span>
  );
}
