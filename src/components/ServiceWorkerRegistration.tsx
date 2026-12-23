'use client';

import { useEffect } from 'react';

/**
 * Registers the minimal offline-fallback service worker (public/sw.js).
 * The worker only serves a static offline page when navigation fails; it
 * never caches financial data, sessions or authenticated pages.
 */
export function ServiceWorkerRegistration() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (!('serviceWorker' in navigator)) return;
    const register = () => {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => undefined);
    };
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
  }, []);
  return null;
}
