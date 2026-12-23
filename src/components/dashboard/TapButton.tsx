'use client';

import { useCallback, type ButtonHTMLAttributes, type MouseEvent } from 'react';
import styles from './AreaVisual.module.css';

/** Botón con respuesta táctil (escala + onda). No altera el comportamiento del onClick. */
export function TapButton({ className = '', onClick, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  const handle = useCallback((e: MouseEvent<HTMLButtonElement>) => {
    const el = e.currentTarget;
    if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches && !el.disabled) {
      const rect = el.getBoundingClientRect();
      const dot = document.createElement('span');
      dot.className = styles.ripple;
      dot.style.left = `${e.clientX - rect.left}px`;
      dot.style.top = `${e.clientY - rect.top}px`;
      el.appendChild(dot);
      window.setTimeout(() => dot.remove(), 600);
    }
    onClick?.(e);
  }, [onClick]);
  return <button type="button" {...rest} onClick={handle} className={`${styles.tap} ${className}`}>{children}</button>;
}
